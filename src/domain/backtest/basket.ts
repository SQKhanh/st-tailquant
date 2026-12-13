import type { OhlcvBar, SolanaPoolSummary } from '../shared/types';
import { computeBasketDiagnostics } from './diagnostics';
import { runBacktest } from './engine';
import type { BacktestParams, BasketBacktestResult, BasketPoolRun } from './types';

/**
 * Ex-post classification. Confirmed inactive status takes priority over positive returns.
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
      survivorOnlyNetReturnPct: null,
      survivorshipBiasGapPct: null,
      unbiasedAssetReturnPct: 0,
      survivorAssetReturnPct: null,
      assetSurvivorshipGapPct: null,
      totalCostDragUsd: 0,
      totalFeeDragUsd: 0,
      totalSlippageDragUsd: 0,
      weightedMaxDrawdownPct: 0,
      diagnostics: computeBasketDiagnostics([], 0),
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
      baseMint: pool.baseMint,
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

  const tsSet = new Set<number>();
  for (const r of runs) {
    for (const pt of r.result.equityCurve) {
      tsSet.add(pt.timestamp);
    }
  }
  // Use the union, including older inactive windows. A leg holds cash before
  // its first bar and carries its last marked value after the final bar.
  const timelineTs = Array.from(tsSet).sort((a, b) => a - b);
  const cursors = new Array<number>(runs.length).fill(0);

  const sampleAtTs = (runIdx: number, ts: number, key: 'netEquity' | 'grossEquity') => {
    const curve = runs[runIdx].result.equityCurve;
    if (!curve.length) return perPoolCapital;
    if (ts < curve[0].timestamp) return perPoolCapital;
    let c = cursors[runIdx];
    while (c + 1 < curve.length && curve[c + 1].timestamp <= ts) {
      c += 1;
    }
    cursors[runIdx] = c;
    return curve[c]?.[key] ?? perPoolCapital;
  };

  const combinedEquityCurve: BasketBacktestResult['combinedEquityCurve'] = [];
  let peakUnbiased = baseParams.capitalUsd;
  let weightedMaxDrawdownPct = 0;

  for (let idx = 0; idx < timelineTs.length; idx++) {
    const ts = timelineTs[idx];
    const unbiasedNetEquity = runs.reduce((acc, _, ri) => acc + sampleAtTs(ri, ts, 'netEquity'), 0);
    const unbiasedGrossEquity = runs.reduce((acc, _, ri) => acc + sampleAtTs(ri, ts, 'grossEquity'), 0);
    const survivorEquity =
      survivorRuns.length > 0
        ? (runs.reduce(
            (acc, r, ri) => (r.isDistressed ? acc : acc + sampleAtTs(ri, ts, 'netEquity')),
            0
          ) /
            survivorRuns.length) *
          count
        : null;

    if (unbiasedNetEquity > peakUnbiased) peakUnbiased = unbiasedNetEquity;
    const dd = peakUnbiased > 0 ? ((peakUnbiased - unbiasedNetEquity) / peakUnbiased) * 100 : 0;
    if (dd > weightedMaxDrawdownPct) weightedMaxDrawdownPct = dd;

    combinedEquityCurve.push({
      index: idx,
      iso: new Date(ts * 1000).toISOString(),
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
    survivorOnlyNetReturnPct: survivorRuns.length ? survivorOnlyNetReturnPct : null,
    survivorshipBiasGapPct: survivorRuns.length ? survivorOnlyNetReturnPct - unbiasedNetReturnPct : null,
    unbiasedAssetReturnPct,
    survivorAssetReturnPct: survivorRuns.length ? survivorAssetReturnPct : null,
    assetSurvivorshipGapPct: survivorRuns.length ? survivorAssetReturnPct - unbiasedAssetReturnPct : null,
    diagnostics: computeBasketDiagnostics(
      runs,
      survivorAssetReturnPct - unbiasedAssetReturnPct
    ),
    totalCostDragUsd: totalFeeDragUsd + totalSlippageDragUsd,
    totalFeeDragUsd,
    totalSlippageDragUsd,
    weightedMaxDrawdownPct,
    runs,
    combinedEquityCurve,
  };
}
