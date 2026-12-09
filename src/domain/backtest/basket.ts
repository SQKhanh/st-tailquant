import type { OhlcvBar, SolanaPoolSummary } from '../shared/types';
import { runBacktest } from './engine';
import type { BacktestParams, BasketBacktestResult, BasketPoolRun } from './types';

/**
 * Strict economic cohort classifier so positively surging assets (+400% rallies) or healthy
 * multi-million-dollar pools are NEVER mislabeled COLLAPSED.
 */
export function classifyCohortPool(
  pool: SolanaPoolSummary,
  underlyingReturnPct: number,
  underlyingMaxDrawdownPct: number
): BasketPoolRun['cohortStatus'] {
  if (
    pool.cohortStatus === 'DEAD_DELISTED' ||
    (pool.isInactiveSource &&
      pool.category === 'delisted_dead' &&
      pool.cohortStatus !== 'DRAWDOWN_COLLAPSED')
  ) {
    return 'DEAD_DELISTED';
  }
  if (underlyingReturnPct > 0) {
    return 'SURVIVOR';
  }
  const hasRealCollapse =
    (underlyingReturnPct <= -35 &&
      (underlyingMaxDrawdownPct >= 70 || pool.reserveUsd < 25_000)) ||
    (pool.reserveUsd < 10_000 && underlyingReturnPct <= -10);
  if (hasRealCollapse) {
    return 'DRAWDOWN_COLLAPSED';
  }
  return 'SURVIVOR';
}

export function runBasketBacktest(
  entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }>,
  baseParams: Omit<BacktestParams, 'poolReserveUsd'>,
  meta?: { totalInactiveSolanaTracked?: number }
): BasketBacktestResult {
  const validEntries = entries.filter((e) => e.bars.length >= 6);
  const count = validEntries.length;
  if (count === 0) {
    return {
      strategy: baseParams.strategy,
      poolCount: 0,
      survivorCount: 0,
      distressedCount: 0,
      deadDelistedCount: 0,
      customInjectedCount: 0,
      distressedRatePct: 0,
      totalInactiveSolanaTracked: meta?.totalInactiveSolanaTracked,
      unbiasedGrossReturnPct: 0,
      unbiasedNetReturnPct: 0,
      survivorOnlyNetReturnPct: 0,
      survivorshipBiasGapPct: 0,
      unbiasedAssetReturnPct: 0,
      survivorAssetReturnPct: 0,
      assetSurvivorshipGapPct: 0,
      totalCostDragUsd: 0,
      totalFeeDragUsd: 0,
      totalSlippageDragUsd: 0,
      weightedMaxDrawdownPct: 0,
      runs: [],
      combinedEquityCurve: [],
    };
  }

  const perPoolCapital = Math.max(100, baseParams.capitalUsd) / count;
  const runs: BasketPoolRun[] = validEntries.map(({ pool, bars }) => {
    const res = runBacktest(pool.address, pool.name, bars, {
      ...baseParams,
      capitalUsd: perPoolCapital,
      feeBps: baseParams.feeBps > 0 ? baseParams.feeBps : pool.feeTierBps,
      poolReserveUsd: pool.reserveUsd,
    });

    const cohortStatus = classifyCohortPool(
      pool,
      res.underlyingReturnPct,
      res.underlyingMaxDrawdownPct
    );
    return {
      poolAddress: pool.address,
      poolName: pool.name,
      dex: pool.dex,
      category: pool.category ?? 'trending',
      cohortStatus,
      isInactiveSource: Boolean(pool.isInactiveSource),
      isCustomInjected: Boolean(pool.isCustomInjected),
      reserveUsd: pool.reserveUsd,
      volume24hUsd: pool.volume24hUsd,
      underlyingReturnPct: res.underlyingReturnPct,
      underlyingMaxDrawdownPct: res.underlyingMaxDrawdownPct,
      grossReturnPct: res.grossReturnPct,
      costDragPct: (res.totalCostDragUsd / perPoolCapital) * 100,
      netReturnPct: res.netReturnPct,
      maxDrawdownPct: res.maxDrawdownPct,
      tradeCount: res.tradeCount,
      isDistressed: cohortStatus !== 'SURVIVOR',
      result: res,
    };
  });

  const distressedRuns = runs.filter((r) => r.isDistressed);
  const deadDelistedRuns = runs.filter((r) => r.cohortStatus === 'DEAD_DELISTED');
  const survivorRuns = runs.filter((r) => !r.isDistressed);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const unbiasedGrossReturnPct = avg(runs.map((r) => r.grossReturnPct));
  const unbiasedNetReturnPct = avg(runs.map((r) => r.netReturnPct));
  const survivorOnlyNetReturnPct =
    survivorRuns.length > 0 ? avg(survivorRuns.map((r) => r.netReturnPct)) : unbiasedNetReturnPct;
  const unbiasedAssetReturnPct = avg(runs.map((r) => r.underlyingReturnPct));
  const survivorAssetReturnPct =
    survivorRuns.length > 0 ? avg(survivorRuns.map((r) => r.underlyingReturnPct)) : unbiasedAssetReturnPct;

  const totalFeeDragUsd = runs.reduce((acc, r) => acc + r.result.feeDragUsd, 0);
  const totalSlippageDragUsd = runs.reduce((acc, r) => acc + r.result.slippageDragUsd, 0);

  const maxLen = Math.max(...runs.map((r) => r.result.equityCurve.length));
  const longestRun = runs.reduce((best, r) =>
    r.result.equityCurve.length > best.result.equityCurve.length ? r : best
  );
  const combinedEquityCurve: BasketBacktestResult['combinedEquityCurve'] = [];
  let peakUnbiased = baseParams.capitalUsd;
  let weightedMaxDrawdownPct = 0;

  for (let idx = 0; idx < maxLen; idx++) {
    const sampleAt = (r: BasketPoolRun, key: 'netEquity' | 'grossEquity') => {
      const len = r.result.equityCurve.length;
      if (r.isInactiveSource && len < maxLen) {
        return r.result.equityCurve[Math.min(idx, len - 1)]?.[key] ?? perPoolCapital;
      }
      const offset = maxLen - len;
      if (idx < offset) return perPoolCapital;
      return r.result.equityCurve[idx - offset]?.[key] ?? perPoolCapital;
    };

    const unbiasedNetEquity = runs.reduce((acc, r) => acc + sampleAt(r, 'netEquity'), 0);
    const unbiasedGrossEquity = runs.reduce((acc, r) => acc + sampleAt(r, 'grossEquity'), 0);
    const survivorEquity =
      survivorRuns.length > 0
        ? (survivorRuns.reduce((acc, r) => acc + sampleAt(r, 'netEquity'), 0) / survivorRuns.length) *
          count
        : unbiasedNetEquity;

    if (unbiasedNetEquity > peakUnbiased) peakUnbiased = unbiasedNetEquity;
    const dd = peakUnbiased > 0 ? ((peakUnbiased - unbiasedNetEquity) / peakUnbiased) * 100 : 0;
    if (dd > weightedMaxDrawdownPct) weightedMaxDrawdownPct = dd;

    combinedEquityCurve.push({
      index: idx,
      iso: longestRun.result.equityCurve[idx]?.iso ?? '',
      unbiasedNetEquity,
      unbiasedGrossEquity,
      survivorEquity,
      drawdownPct: dd,
    });
  }

  return {
    strategy: baseParams.strategy,
    poolCount: runs.length,
    survivorCount: survivorRuns.length,
    distressedCount: distressedRuns.length,
    deadDelistedCount: deadDelistedRuns.length,
    customInjectedCount: runs.filter((r) => r.isCustomInjected).length,
    distressedRatePct: (distressedRuns.length / runs.length) * 100,
    totalInactiveSolanaTracked: meta?.totalInactiveSolanaTracked,
    unbiasedGrossReturnPct,
    unbiasedNetReturnPct,
    survivorOnlyNetReturnPct,
    survivorshipBiasGapPct: survivorOnlyNetReturnPct - unbiasedNetReturnPct,
    unbiasedAssetReturnPct,
    survivorAssetReturnPct,
    assetSurvivorshipGapPct: survivorAssetReturnPct - unbiasedAssetReturnPct,
    totalCostDragUsd: totalFeeDragUsd + totalSlippageDragUsd,
    totalFeeDragUsd,
    totalSlippageDragUsd,
    weightedMaxDrawdownPct,
    runs,
    combinedEquityCurve,
  };
}
