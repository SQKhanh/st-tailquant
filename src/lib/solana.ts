import { withTtlCache } from './cache';
import { getBatchSolanaTokenPrices, getTokenMetadataBatch } from './coingecko';
import { SOL_MINT } from './presets';
import { buildWalletRiskReport } from './wallet-risk';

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

export async function scanSolanaWalletRisk(address: string) {
  const clean = address.trim();
  if (!isValidSolanaAddress(clean)) {
    throw new Error('Invalid Solana base58 wallet address');
  }

  return withTtlCache(`wallet:${clean}`, 45_000, async () => {
    const [balRes, classicRes, tok22Res] = await Promise.all([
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
    ]);

    const solBalance = (balRes?.value ?? 0) / 1e9;
    const mintAmounts = new Map<string, number>();

    for (const item of [...(classicRes?.value || []), ...(tok22Res?.value || [])]) {
      const info = item.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
      if (mint && amt > 0) {
        mintAmounts.set(mint, (mintAmounts.get(mint) ?? 0) + amt);
      }
    }

    // Add native SOL into holdings map cleanly
    if (solBalance > 0) {
      mintAmounts.set(SOL_MINT, (mintAmounts.get(SOL_MINT) ?? 0) + solBalance);
    }

    // Cap batch pricing to top 90 mints by UI balance / known mints to keep latency fast
    const allMints = Array.from(mintAmounts.keys()).slice(0, 90);
    const prices = await getBatchSolanaTokenPrices(allMints);

    // Sort mints by USD value so we pull token metadata & onchain authorities for top holdings
    const sortedMints = [...mintAmounts.entries()]
      .map(([mint, uiAmount]) => ({
        mint,
        uiAmount,
        valueUsd: uiAmount * (prices[mint]?.priceUsd ?? 0),
      }))
      .sort((a, b) => b.valueUsd - a.valueUsd);

    const topMints = sortedMints.slice(0, 15).map((x) => x.mint);
    const [metaMap, authorityEntries] = await Promise.all([
      getTokenMetadataBatch(topMints).catch(
        () => ({} as Record<string, { symbol: string; name: string; reserveUsd: number | null }>)
      ),
      Promise.all(
        topMints.slice(0, 8).map(async (m) => {
          const auth = await getTokenMintAuthorities(m).catch(() => ({
            mintAuthorityActive: null,
            freezeAuthorityActive: null,
            decimals: 6,
          }));
          return [m, auth] as const;
        })
      ),
    ]);

    const authMap = Object.fromEntries(authorityEntries);

    const holdingsInput = sortedMints.map((item) => {
      const p = prices[item.mint]?.priceUsd ?? 0;
      const m = metaMap[item.mint];
      const auth = authMap[item.mint];
      const isSol = item.mint === SOL_MINT;
      return {
        mint: item.mint,
        symbol: isSol ? 'SOL' : m?.symbol || item.mint.slice(0, 6),
        name: isSol ? 'Solana (Native + WSOL)' : m?.name || 'Solana SPL Token',
        uiAmount: item.uiAmount,
        priceUsd: p,
        poolReserveUsd: isSol ? 50_000_000 : m?.reserveUsd ?? null,
        mintAuthorityActive: isSol ? false : auth?.mintAuthorityActive ?? null,
        freezeAuthorityActive: isSol ? false : auth?.freezeAuthorityActive ?? null,
      };
    });

    const report = buildWalletRiskReport(clean, solBalance, holdingsInput);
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
