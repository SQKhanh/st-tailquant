import { withTtlCache } from '@/adapters/cache';
import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
  getTokenMetadataBatch,
  getWalletAnalystBalances,
  getWalletAnalystPnl,
} from '@/adapters/coingecko';
import {
  fetchWalletRawHoldings,
  getBatchMintAuthorities,
  type ParsedTokenAccountItem,
} from '@/adapters/solana-rpc';
import {
  buildWalletRiskReport,
  classifyHoldingBucket,
  computeEmpiricalBeta,
  prioritizeWalletMintsForPricing,
} from '@/domain/portfolio/risk-engine';
import { allAccounts, observeWallet, readWallet, type WalletObservation } from '@/domain/portfolio/coverage';
import { computeWalletStressScenarios } from '@/domain/portfolio/stress';
import type {
  WalletHistoricalPnlSummary,
  WalletStressScenario,
} from '@/domain/portfolio/types';
import { isPhantomAirdropMark } from '@/domain/shared/anomaly';
import { PRESET_POOLS, SOL_MINT } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface WalletAuditServiceResult extends WalletObservation {
  stressScenarios: WalletStressScenario[];
  historicalPnl: WalletHistoricalPnlSummary | null;
  provenance: {
    cached: boolean;
    stale: boolean;
    fetchedAt: number;
    ageSeconds: number;
  };
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

async function computeWalletReport(clean: string, signal?: AbortSignal): Promise<WalletObservation> {
  const [rpcOutcome, cgBalancesRes, freshSolRes, solPoolRes] = await Promise.all([
    fetchWalletRawHoldings(clean, signal)
      .catch(() => ({
        solBalance: 0,
        isExecutableAccount: false,
        accounts: [] as ParsedTokenAccountItem[],
        rpc: { native: false, spl: false, token2022: false },
      })),
    getWalletAnalystBalances(clean).catch(() => null),
    getFreshSolSpotUsd().catch(() => null),
    getPoolDetails(PRESET_POOLS[0].address, signal).catch(() => null),
  ]);

  const rpc = rpcOutcome.rpc;
  const degraded = !allAccounts(rpc);
  let solBalance = rpcOutcome.solBalance;
  const mintAmounts = new Map<string, number>();
  if (solBalance > 0) mintAmounts.set(SOL_MINT, solBalance);

  for (const item of rpcOutcome.accounts) {
    const info = item.account?.data?.parsed?.info;
    const mint = info?.mint;
    const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
    if (mint && amt > 0) mintAmounts.set(mint, (mintAmounts.get(mint) ?? 0) + amt);
  }

  const rpcMints = Array.from(mintAmounts.keys());
  const cg = cgBalancesRes && !cgBalancesRes.stale ? cgBalancesRes.data : null;
  const cgBalances = cg?.balances ?? [];
  let usedFallback = false;
  if (degraded) {
    for (const b of cgBalances) {
      // A fallback can fill a missing mint, never overwrite or add to observed units.
      if (b.mint && Number.isFinite(b.amount) && b.amount > 0 && !mintAmounts.has(b.mint)) {
        usedFallback = true;
        mintAmounts.set(b.mint, b.amount);
        if (b.mint === SOL_MINT) solBalance = b.amount;
      }
    }
  }

  const cgPriceFallback: Record<string, { priceUsd: number; symbol: string; name: string }> = {};
  for (const b of cgBalances) {
    if (b.mint && Number.isFinite(b.priceUsd) && b.priceUsd > 0) {
      cgPriceFallback[b.mint] = { priceUsd: b.priceUsd, symbol: b.symbol, name: b.name };
    }
  }

  const allMints = prioritizeWalletMintsForPricing(
    // Match the old price request budget: native/SPL failures used only
    // CoinGecko holdings. Keep newly visible units even if no mark is available.
    rpc.native && rpc.spl ? rpcMints : cgBalances.filter(b => b.amount > 0).map(b => b.mint),
    cgBalances.map((b) => b.mint),
    150
  );
  const prices = await getBatchSolanaTokenPrices(allMints, true, true).catch(
    () => ({} as Awaited<ReturnType<typeof getBatchSolanaTokenPrices>>)
  );
  if (!freshSolRes?.stale && freshSolRes?.data?.priceUsd && Number.isFinite(freshSolRes.data.priceUsd) && freshSolRes.data.priceUsd > 0) {
    prices[SOL_MINT] = {
      ...(prices[SOL_MINT] || { marketCapUsd: 0, volume24hUsd: 0, change24hPct: 0 }),
      priceUsd: freshSolRes.data.priceUsd,
    };
  }

  const hasLiveOnchainMarketFeed = Object.keys(prices).length > 0;
  const spoofFilteredTokens: Array<{ mint: string; symbol: string; phantomUsd: number }> = [];
  const spoofedSet = new Set<string>();
  const sortedMints = [...mintAmounts.entries()]
    .map(([mint, uiAmount]) => {
      const onchainPrice = prices[mint];
      const hasMark = Number.isFinite(onchainPrice?.priceUsd) && onchainPrice.priceUsd > 0;
      if (!hasMark && cgPriceFallback[mint]) usedFallback = true;
      const rawPx = hasMark ? onchainPrice.priceUsd : cgPriceFallback[mint]?.priceUsd ?? 0;
      const vol24 =
        onchainPrice !== undefined
          ? onchainPrice.volume24hUsd
          : hasLiveOnchainMarketFeed && cgPriceFallback[mint]
            ? 0
            : null;
      const rawVal = uiAmount * rawPx;
      const fallbackSym = cgPriceFallback[mint]?.symbol;
      const quarantined = isPhantomAirdropMark(mint, rawVal, vol24, fallbackSym);
      if (quarantined) {
        spoofedSet.add(mint);
        spoofFilteredTokens.push({ mint, symbol: fallbackSym || mint.slice(0, 6), phantomUsd: rawVal });
      }
      const effectivePx = quarantined ? 0 : rawPx;
      return { mint, uiAmount, priceUsd: effectivePx, valueUsd: uiAmount * effectivePx, vol24 };
    })
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const topMetaMints = degraded ? [] : sortedMints.filter((x) => x.valueUsd > 0).slice(0, 45).map((x) => x.mint);
  const topAuthMints = degraded ? [] : sortedMints.slice(0, 15).map((x) => x.mint);
  const [metaMap, authMap] = await Promise.all([
    getTokenMetadataBatch(topMetaMints).catch(
      () =>
        ({}) as Record<
          string,
          { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }
        >
    ),
    getBatchMintAuthorities(topAuthMints).catch(
      () =>
        ({}) as Record<
          string,
          { mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; decimals: number }
        >
    ),
  ]);

  const betaTargets = sortedMints
    .filter((item) => {
      if (item.valueUsd <= 0) return false;
      const m = metaMap[item.mint];
      if (!m?.topPoolAddress) return false;
      const bucket = classifyHoldingBucket(item.mint, m.symbol || '');
      return bucket === 'LONG_TAIL' || bucket === 'RWA';
    })
    .slice(0, 3);

  const betaMap: Record<string, number> = {};
  if (betaTargets.length > 0) {
    const [solDailyRes, ...tokDailyResults] = await Promise.allSettled([
      getPoolOhlcv(PRESET_POOLS[0].address, 'day', 1, 30, signal),
      ...betaTargets.map((bt) =>
        getPoolOhlcv(metaMap[bt.mint].topPoolAddress as string, 'day', 1, 30, signal)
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

  const liveSolPoolReserveUsd =
    solPoolRes?.data?.reserveUsd && solPoolRes.data.reserveUsd > 0
      ? solPoolRes.data.reserveUsd
      : 15_000_000;

  const holdingsInput = sortedMints.map((item) => {
    const m = metaMap[item.mint];
    const cgMeta = cgPriceFallback[item.mint];
    const auth = authMap[item.mint];
    const isSol = item.mint === SOL_MINT;
    const sym = isSol ? 'SOL' : m?.symbol || cgMeta?.symbol || item.mint.slice(0, 6);
    const reserve = isSol ? liveSolPoolReserveUsd : m?.reserveUsd ?? null;
    const secondarySpoof =
      !spoofedSet.has(item.mint) &&
      item.valueUsd > 0 &&
      isPhantomAirdropMark(item.mint, item.valueUsd, item.vol24, sym, reserve);
    if (secondarySpoof) {
      spoofedSet.add(item.mint);
      spoofFilteredTokens.push({ mint: item.mint, symbol: sym, phantomUsd: item.valueUsd });
    }
    return {
      mint: item.mint,
      symbol: sym,
      name: isSol ? 'Solana (Native + WSOL)' : m?.name || cgMeta?.name || 'Solana SPL Token',
      uiAmount: item.uiAmount,
      priceUsd: secondarySpoof ? 0 : item.priceUsd,
      poolReserveUsd: reserve,
      mintAuthorityActive: isSol ? false : auth?.mintAuthorityActive ?? null,
      freezeAuthorityActive: isSol ? false : auth?.freezeAuthorityActive ?? null,
      measuredBeta: betaMap[item.mint] ?? null,
    };
  });

  const syncedSolBalance = mintAmounts.get(SOL_MINT) ?? solBalance;
  const report = buildWalletRiskReport(clean, syncedSolBalance, holdingsInput, {
    totalTokenAccounts: mintAmounts.size,
    cgBalancesMerged: cgBalances.length > 0,
    isExecutableAccount: Boolean(rpcOutcome.isExecutableAccount),
    spoofFilteredTokens,
  });
  const observation = observeWallet(report, rpc, usedFallback ? 'fallback' : cg ? 'available' : 'unavailable');
  if (degraded || report.unpricedTokenCount) {
    observation.coverage.observed = holdingsInput.map(h => ({
      mint: h.mint, amount: h.uiAmount, priceUsd: h.priceUsd > 0 ? h.priceUsd : null,
    }));
  }
  return observation;
}

export async function runWalletAuditService(
  address: string,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<WalletAuditServiceResult> {
  const clean = address.trim();
  if (!isValidBase58(clean)) {
    throw new ServiceHttpError(400, 'Invalid Solana base58 wallet address');
  }

  telemetry?.addUpstream('solana-rpc');
  telemetry?.addUpstream('coingecko');

  const [reportCache, pnlRes] = await Promise.all([
    withTtlCache(
      `wallet:v8:${clean}`,
      45_000,
      () => computeWalletReport(clean, signal),
      { shouldCache: (r) => r.coverage.status === 'complete' || r.coverage.status === 'empty' }
    ),
    getWalletAnalystPnl(clean).catch(() => null),
  ]);

  telemetry?.recordCacheState(reportCache);

  const observation = readWallet({ ...reportCache.data, stale: reportCache.stale });
  const { report } = observation;
  return {
    ...observation,
    stressScenarios: report && 'holdings' in report ? computeWalletStressScenarios(report) : [],
    historicalPnl: pnlRes?.data ?? null,
    provenance: {
      cached: reportCache.cached,
      stale: reportCache.stale,
      fetchedAt: reportCache.fetchedAt,
      ageSeconds: reportCache.ageSeconds,
    },
    cached: reportCache.cached,
    stale: reportCache.stale,
    fetchedAt: reportCache.fetchedAt,
    ageSeconds: reportCache.ageSeconds,
  };
}
