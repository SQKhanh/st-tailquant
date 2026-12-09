import { withTtlCache } from './cache';
import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolOhlcv,
  getTokenMetadataBatch,
  getWalletAnalystBalances,
} from './coingecko';
import { PRESET_POOLS, SOL_MINT } from './presets';
import {
  buildWalletRiskReport,
  classifyHoldingBucket,
  computeEmpiricalBeta,
  isPhantomAirdropMark,
  prioritizeWalletMintsForPricing,
} from './wallet-risk';

const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

function getSolanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
}

export function isValidSolanaAddress(addr: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim());
}

async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(getSolanaRpcUrl(), {
    method: 'POST',
    signal: AbortSignal.timeout(9_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error) {
    throw new Error(`Solana RPC error: ${json.error.message}`);
  }
  return json.result as T;
}

interface ParsedTokenAccountItem {
  account?: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            uiAmount?: number | null;
            decimals?: number;
          };
        };
      };
    };
  };
}

export async function getTokenMintAuthorities(mint: string): Promise<{
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  decimals: number;
}> {
  if (!isValidSolanaAddress(mint)) {
    return { mintAuthorityActive: null, freezeAuthorityActive: null, decimals: 6 };
  }
  const cached = await withTtlCache(`mintauth:${mint}`, 120_000, async () => {
    const info = await rpcCall<{
      value?: {
        data?: {
          parsed?: {
            info?: {
              mintAuthority?: string | null;
              freezeAuthority?: string | null;
              decimals?: number;
            };
          };
        };
      };
    }>('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);

    const parsed = info?.value?.data?.parsed?.info;
    if (!parsed) {
      return { mintAuthorityActive: null, freezeAuthorityActive: null, decimals: 6 };
    }
    return {
      mintAuthorityActive: Boolean(parsed.mintAuthority),
      freezeAuthorityActive: Boolean(parsed.freezeAuthority),
      decimals: Number(parsed.decimals ?? 6),
    };
  });
  return cached.data;
}

export async function getBatchMintAuthorities(mints: string[]): Promise<
  Record<
    string,
    { mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; decimals: number }
  >
> {
  const valid = mints.filter((m) => isValidSolanaAddress(m)).slice(0, 15);
  if (valid.length === 0) return {};
  const cached = await withTtlCache(`batchmintauth:${valid.join(',')}`, 120_000, async () => {
    const info = await rpcCall<{
      value?: Array<{
        data?: {
          parsed?: {
            info?: {
              mintAuthority?: string | null;
              freezeAuthority?: string | null;
              decimals?: number;
            };
          };
        };
      } | null>;
    }>('getMultipleAccounts', [valid, { encoding: 'jsonParsed' }]);

    const map: Record<
      string,
      { mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; decimals: number }
    > = {};
    valid.forEach((mint, idx) => {
      const parsed = info?.value?.[idx]?.data?.parsed?.info;
      if (parsed) {
        map[mint] = {
          mintAuthorityActive: Boolean(parsed.mintAuthority),
          freezeAuthorityActive: Boolean(parsed.freezeAuthority),
          decimals: Number(parsed.decimals ?? 6),
        };
      }
    });
    return map;
  });
  return cached.data;
}

export async function scanSolanaWalletRisk(address: string) {
  const clean = address.trim();
  if (!isValidSolanaAddress(clean)) {
    throw new Error('Invalid Solana base58 wallet address');
  }

  return withTtlCache(`wallet:v3:${clean}`, 45_000, async () => {
    const [balRes, classicRes, tok22Res, cgBalancesRes, freshSolRes] = await Promise.all([
      rpcCall<{ value: number }>('getBalance', [clean]),
      rpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
        clean,
        { programId: TOKEN_PROGRAM_ID },
        { encoding: 'jsonParsed' },
      ]),
      rpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
        clean,
        { programId: TOKEN_2022_PROGRAM_ID },
        { encoding: 'jsonParsed' },
      ]).catch(() => ({ value: [] as ParsedTokenAccountItem[] })),
      getWalletAnalystBalances(clean).catch(() => ({ data: { totalValueUsd: 0, balances: [] } })),
      getFreshSolSpotUsd().catch(() => null),
    ]);

    const solBalance = (balRes?.value ?? 0) / 1e9;
    const mintAmounts = new Map<string, number>();

    // Insert native SOL FIRST before token iteration (plus explicit prioritization below!)
    if (solBalance > 0) {
      mintAmounts.set(SOL_MINT, solBalance);
    }

    for (const item of [...(classicRes?.value || []), ...(tok22Res?.value || [])]) {
      const info = item.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
      if (mint && amt > 0) {
        mintAmounts.set(mint, (mintAmounts.get(mint) ?? 0) + amt);
      }
    }

    const cgBalances = cgBalancesRes.data.balances || [];
    const cgPriceFallback: Record<string, { priceUsd: number; symbol: string; name: string }> = {};
    for (const b of cgBalances) {
      if (b.mint && b.priceUsd > 0) {
        cgPriceFallback[b.mint] = { priceUsd: b.priceUsd, symbol: b.symbol, name: b.name };
      }
    }

    // Prioritize SOL, stables, LSTs, and CoinGecko high-value balances BEFORE slicing!
    const allMints = prioritizeWalletMintsForPricing(
      Array.from(mintAmounts.keys()),
      cgBalances.map((b) => b.mint),
      150
    );
    const prices = await getBatchSolanaTokenPrices(allMints);
    if (freshSolRes?.data?.priceUsd && freshSolRes.data.priceUsd > 0) {
      prices[SOL_MINT] = {
        ...(prices[SOL_MINT] || { marketCapUsd: 0, volume24hUsd: 0, change24hPct: 0 }),
        priceUsd: freshSolRes.data.priceUsd,
      };
    }

    // Quarantine zero-volume / zero-onchain-market spoof airdrop marks (>= $5K claim, < $100 24h DEX vol) BEFORE NAV
    const hasLiveOnchainMarketFeed = Object.keys(prices).length > 0;
    const spoofFilteredTokens: Array<{ mint: string; symbol: string; phantomUsd: number }> = [];
    const sortedMints = [...mintAmounts.entries()]
      .map(([mint, uiAmount]) => {
        const onchainPrice = prices[mint];
        const rawPx = onchainPrice?.priceUsd ?? cgPriceFallback[mint]?.priceUsd ?? 0;
        const vol24 =
          onchainPrice !== undefined
            ? onchainPrice.volume24hUsd
            : hasLiveOnchainMarketFeed && cgPriceFallback[mint]
              ? 0
              : null;
        const rawVal = uiAmount * rawPx;
        const quarantined = isPhantomAirdropMark(mint, rawVal, vol24);
        if (quarantined) {
          const fallbackSym = cgPriceFallback[mint]?.symbol || mint.slice(0, 6);
          spoofFilteredTokens.push({ mint, symbol: fallbackSym, phantomUsd: rawVal });
        }
        const effectivePx = quarantined ? 0 : rawPx;
        return {
          mint,
          uiAmount,
          priceUsd: effectivePx,
          valueUsd: uiAmount * effectivePx,
        };
      })
      .sort((a, b) => b.valueUsd - a.valueUsd);

    const topMints = sortedMints.slice(0, 15).map((x) => x.mint);
    const [metaMap, authMap] = await Promise.all([
      getTokenMetadataBatch(topMints).catch(
        () =>
          ({} as Record<
            string,
            { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }
          >)
      ),
      getBatchMintAuthorities(topMints).catch(
        () =>
          ({} as Record<
            string,
            {
              mintAuthorityActive: boolean | null;
              freezeAuthorityActive: boolean | null;
              decimals: number;
            }
          >)
      ),
    ]);

    // Compute empirical 30-day Beta vs SOL for top 3 non-SOL/non-stable holdings using 30d CoinGecko OHLCV
    const betaTargets = sortedMints
      .filter((item) => {
        if (item.valueUsd <= 0) return false;
        const sym = metaMap[item.mint]?.symbol || '';
        const bucket = classifyHoldingBucket(item.mint, sym);
        return (bucket === 'LONG_TAIL' || bucket === 'RWA') && Boolean(metaMap[item.mint]?.topPoolAddress);
      })
      .slice(0, 3);

    const betaMap: Record<string, number> = {};
    if (betaTargets.length > 0) {
      const [solDailyRes, ...tokDailyResults] = await Promise.allSettled([
        getPoolOhlcv(PRESET_POOLS[0].address, 'day', 1, 30),
        ...betaTargets.map((bt) =>
          getPoolOhlcv(metaMap[bt.mint].topPoolAddress as string, 'day', 1, 30)
        ),
      ]);
      if (solDailyRes.status === 'fulfilled' && solDailyRes.value.data.length >= 7) {
        const solBars = solDailyRes.value.data;
        betaTargets.forEach((bt, idx) => {
          const r = tokDailyResults[idx];
          if (r && r.status === 'fulfilled') {
            const emp = computeEmpiricalBeta(r.value.data, solBars);
            if (emp) betaMap[bt.mint] = emp.beta;
          }
        });
      }
    }

    const holdingsInput = sortedMints.map((item) => {
      const p = item.priceUsd;
      const m = metaMap[item.mint];
      const cgMeta = cgPriceFallback[item.mint];
      const auth = authMap[item.mint];
      const isSol = item.mint === SOL_MINT;
      return {
        mint: item.mint,
        symbol: isSol ? 'SOL' : m?.symbol || cgMeta?.symbol || item.mint.slice(0, 6),
        name: isSol ? 'Solana (Native + WSOL)' : m?.name || cgMeta?.name || 'Solana SPL Token',
        uiAmount: item.uiAmount,
        priceUsd: p,
        poolReserveUsd: isSol ? 50_000_000 : m?.reserveUsd ?? null,
        mintAuthorityActive: isSol ? false : auth?.mintAuthorityActive ?? null,
        freezeAuthorityActive: isSol ? false : auth?.freezeAuthorityActive ?? null,
        measuredBeta: betaMap[item.mint] ?? null,
      };
    });

    const report = buildWalletRiskReport(clean, solBalance, holdingsInput, {
      totalTokenAccounts: mintAmounts.size,
      cgBalancesMerged: cgBalances.length > 0,
      spoofFilteredTokens,
    });
    return report;
  });
}

export async function pingSolanaRpc(): Promise<{ ok: boolean; slot: number | null }> {
  try {
    const slot = await rpcCall<number>('getSlot', []);
    return { ok: typeof slot === 'number', slot };
  } catch {
    return { ok: false, slot: null };
  }
}
