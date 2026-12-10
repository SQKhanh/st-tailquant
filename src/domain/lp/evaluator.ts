import type { SolanaPoolSummary } from '../shared/types';
import {
  computeExpectedLvrCostPct,
  computeSigmaCoupledRebalanceDragPct,
  expectedHorizonImpermanentLoss,
} from './breach-lvr';
import {
  clmmEfficiencyMultiplier,
  computeBreakevenTurnoverPct,
  cpmmImpermanentLoss,
  evaluateClmmRatio,
} from './math';
import type { LpPoolEvaluation } from './types';

export function simulateLpScenario(params: {
  capitalUsd: number;
  shockPct: number;
  lowerRatio: number;
  upperRatio: number;
  fullRangeFeeAprPct: number;
  effectiveRangeFeeAprPct: number;
  horizonDays: number;
}): {
  priceRatio: number;
  inRange: boolean;
  hodlValueUsd: number;
  hodlPnlUsd: number;
  clmmHodlValueUsd: number;
  clmmHodlPnlUsd: number;
  cpmmValueUsd: number;
  cpmmPnlUsd: number;
  cpmmIlUsd: number;
  clmmValueUsd: number;
  clmmPnlUsd: number;
  clmmInstantValueUsd: number;
  clmmInstantPnlUsd: number;
  clmmFeesAccruedUsd: number;
  clmmMaxFeeCushionUsd: number;
  clmmIlUsd: number;
  clmmBasePct: number;
  clmmQuotePct: number;
  compositionAlert: string;
} {
  const {
    capitalUsd,
    shockPct,
    lowerRatio,
    upperRatio,
    fullRangeFeeAprPct,
    effectiveRangeFeeAprPct,
    horizonDays,
  } = params;
  const r = Math.max(0.05, 1 + shockPct / 100);
  const pa = Math.max(0.01, lowerRatio);
  const pb = Math.max(pa + 0.0005, upperRatio);
  const inRange = r > pa && r < pb;

  const hodlValueUsd = capitalUsd * ((1 + r) / 2);
  const hodlPnlUsd = hodlValueUsd - capitalUsd;
  const cpmmPrincipal = hodlValueUsd * (1 + cpmmImpermanentLoss(r));
  const cpmmIlUsd = cpmmPrincipal - hodlValueUsd;
  const cpmmFees = capitalUsd * (fullRangeFeeAprPct / 100) * (horizonDays / 365);
  const cpmmValueUsd = cpmmPrincipal + cpmmFees;

  const clmm = evaluateClmmRatio(r, pa, pb);
  const clmmHodlEquiv = capitalUsd * (clmm.vHodl / clmm.v0);
  const clmmPrincipal = capitalUsd * (clmm.vLp / clmm.v0);
  const clmmIlUsd = clmmPrincipal - clmmHodlEquiv;

  const clmmInstantValueUsd = clmmPrincipal;
  const clmmInstantPnlUsd = clmmInstantValueUsd - capitalUsd;
  const clmmMaxFeeCushionUsd = capitalUsd * (effectiveRangeFeeAprPct / 100) * (horizonDays / 365);
  const clmmFeesAccruedUsd = inRange ? clmmMaxFeeCushionUsd : 0;
  const clmmValueUsd = clmmInstantValueUsd + clmmFeesAccruedUsd;

  const compositionAlert =
    r <= pa
      ? 'TOXIC CONVERSION: 100% BASE ASSET (0% USDC · Fee accrual halted)'
      : r >= pb
        ? 'UPPER EXIT: 100% QUOTE / USDC (Zero base upside · Fee accrual halted)'
        : `${clmm.baseWeightPct.toFixed(0)}% Base / ${clmm.quoteWeightPct.toFixed(0)}% Quote (Active fees)`;

  return {
    priceRatio: r,
    inRange,
    hodlValueUsd,
    hodlPnlUsd,
    clmmHodlValueUsd: clmmHodlEquiv,
    clmmHodlPnlUsd: clmmHodlEquiv - capitalUsd,
    cpmmValueUsd,
    cpmmPnlUsd: cpmmValueUsd - capitalUsd,
    cpmmIlUsd,
    clmmValueUsd,
    clmmPnlUsd: clmmValueUsd - capitalUsd,
    clmmInstantValueUsd,
    clmmInstantPnlUsd,
    clmmFeesAccruedUsd,
    clmmMaxFeeCushionUsd,
    clmmIlUsd,
    clmmBasePct: clmm.baseWeightPct,
    clmmQuotePct: clmm.quoteWeightPct,
    compositionAlert,
  };
}

export function evaluateLpPools(
  pools: SolanaPoolSummary[],
  annualizedVol: number,
  capitalUsd: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number,
  volByPool?: Record<string, number>
): LpPoolEvaluation[] {
  const effMult = clmmEfficiencyMultiplier(lowerRatio, upperRatio);
  const ilStatsCache = new Map<string, ReturnType<typeof expectedHorizonImpermanentLoss>>();
  const getIlStats = (vol: number) => {
    const key = vol.toFixed(4);
    const cached = ilStatsCache.get(key);
    if (cached) return cached;
    const computed = expectedHorizonImpermanentLoss(vol, horizonDays, lowerRatio, upperRatio);
    ilStatsCache.set(key, computed);
    return computed;
  };

  return pools.map((p) => {
    const rowVol = volByPool?.[p.address] ?? annualizedVol;
    const ilStats = getIlStats(rowVol);
    const feeRate = p.feeTierBps / 10_000;
    const safeReserve = Math.max(1, p.reserveUsd);
    const actualDailyTurnoverPct = (p.volume24hUsd / safeReserve) * 100;
    const poolBaseFeeAprPct = ((p.volume24hUsd * feeRate) / safeReserve) * 365 * 100;

    const isConcentrated =
      p.dex.includes('clmm') || p.dex.includes('orca') || p.dex.includes('meteora');
    // Pool TVL on Orca/Raydium/Meteora is already concentrated inside active ticks; normalize
    // against typical pool baseline + own capital dilution L_you/(L_active + L_you) so yields stay real.
    const activePoolBaseline = isConcentrated ? (p.feeTierBps <= 5 ? 10 : 6) : 1;
    const capitalDilution = safeReserve / (safeReserve + Math.max(0, capitalUsd));
    const isOutOfRangeAtSpot = isConcentrated && (lowerRatio >= 1 || upperRatio <= 1);
    const appliedConvMult = isConcentrated ? effMult : 1;
    const activeFeeShareMult =
      (isConcentrated ? Math.min(8, Math.max(0.2, effMult / activePoolBaseline)) : 1) *
      capitalDilution;
    const appliedTimeProb = isOutOfRangeAtSpot ? 0 : isConcentrated ? ilStats.timeInRangeProbPct / 100 : 1;
    const fullRangeFeeAprPct = poolBaseFeeAprPct * (isConcentrated ? 1 / activePoolBaseline : 1) * capitalDilution;
    const effectiveRangeFeeAprPct = isOutOfRangeAtSpot
      ? 0
      : poolBaseFeeAprPct * activeFeeShareMult * appliedTimeProb;

    const expectedFeeReturnHorizonPct = effectiveRangeFeeAprPct * (horizonDays / 365);
    const expectedClmmIlPct = isOutOfRangeAtSpot ? 0 : ilStats.expectedClmmIlPct;
    const activeIlPct = isConcentrated ? expectedClmmIlPct : ilStats.expectedCpmmIlPct;
    const netCpmmEdgeVsHodlPct = fullRangeFeeAprPct * (horizonDays / 365) + ilStats.expectedCpmmIlPct;
    const netClmmEdgeVsHodlPct = isOutOfRangeAtSpot ? 0 : expectedFeeReturnHorizonPct + activeIlPct;

    const rebalanceDragPct =
      isConcentrated && !isOutOfRangeAtSpot
        ? computeSigmaCoupledRebalanceDragPct({
            annualizedVol: rowVol,
            horizonDays,
            lowerRatio,
            upperRatio,
            firstPassageTouchProbPct: ilStats.firstPassageTouchProbPct,
            feeTierBps: p.feeTierBps,
          })
        : 0;

    const expectedLvrCostPct = isOutOfRangeAtSpot
      ? 0
      : computeExpectedLvrCostPct(
          rowVol,
          horizonDays,
          appliedConvMult,
          appliedTimeProb * 100
        );
    const netClmmEdgeAfterRebalancePct = isOutOfRangeAtSpot ? 0 : netClmmEdgeVsHodlPct - rebalanceDragPct;
    const netClmmEdgeAfterLvrPct = isOutOfRangeAtSpot
      ? 0
      : expectedFeeReturnHorizonPct - expectedLvrCostPct - rebalanceDragPct;

    return {
      poolAddress: p.address,
      poolName: p.name,
      dex: p.dex,
      feeTierBps: p.feeTierBps,
      reserveUsd: p.reserveUsd,
      volume24hUsd: p.volume24hUsd,
      isAnomalyFlagged: p.isAnomalyFlagged,
      anomalyReason: p.anomalyReason,
      fullRangeFeeAprPct,
      clmmEfficiencyMultiplier: appliedConvMult,
      activeFeeShareMultiplier: activeFeeShareMult,
      timeInRangeProbPct: appliedTimeProb * 100,
      effectiveRangeFeeAprPct,
      expectedFeeReturnHorizonPct,
      expectedCpmmIlHorizonPct: ilStats.expectedCpmmIlPct,
      expectedClmmIlHorizonPct: expectedClmmIlPct,
      expectedLvrCostPct,
      netCpmmEdgeVsHodlPct,
      netClmmEdgeVsHodlPct,
      rebalanceDragPct,
      netClmmEdgeAfterRebalancePct,
      netClmmEdgeAfterLvrPct,
      lowerBreachProbPct: ilStats.lowerBreachProbPct,
      upperBreachProbPct: ilStats.upperBreachProbPct,
      terminalOutOfRangeProbPct: ilStats.terminalOutOfRangeProbPct,
      firstPassageTouchProbPct: ilStats.firstPassageTouchProbPct,
      outOfRangeProbPct: ilStats.outOfRangeProbPct,
      projectedNetUsd: capitalUsd * (netClmmEdgeAfterRebalancePct / 100),
      actualDailyTurnoverPct,
      breakevenDailyTurnoverPct: isOutOfRangeAtSpot
        ? 0
        : computeBreakevenTurnoverPct(
            activeIlPct - rebalanceDragPct,
            p.feeTierBps,
            activeFeeShareMult,
            appliedTimeProb * 100,
            horizonDays
          ),
      pairAnnualVolPct: rowVol * 100,
    };
  });
}
