import type { SolanaPoolSummary } from '../shared/types';
import {
  computeExpectedLvrCostPct,
  computeSigmaCoupledRebalanceDragPct,
  expectedHorizonImpermanentLoss,
} from './breach-lvr';
import {
  clmmEfficiencyMultiplier,
  clmmImpermanentLoss,
  computeBreakevenTurnoverPct,
  cpmmImpermanentLoss,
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
  const pa = Math.min(lowerRatio, 0.999);
  const pb = Math.max(upperRatio, 1.001);
  const inRange = r > pa && r < pb;

  const hodlValueUsd = capitalUsd * ((1 + r) / 2);
  const hodlPnlUsd = hodlValueUsd - capitalUsd;
  const cpmmPrincipal = hodlValueUsd * (1 + cpmmImpermanentLoss(r));
  const cpmmIlUsd = cpmmPrincipal - hodlValueUsd;
  const cpmmFees = capitalUsd * (fullRangeFeeAprPct / 100) * (horizonDays / 365);
  const cpmmValueUsd = cpmmPrincipal + cpmmFees;

  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);
  const x0 = 1 - 1 / sqrtPb;
  const y0 = 1 - sqrtPa;
  const v0 = Math.max(1e-9, x0 + y0);
  const clmmHodlEquiv = capitalUsd * ((x0 * r + y0) / v0);
  const clmmPrincipal = clmmHodlEquiv * (1 + clmmImpermanentLoss(r, lowerRatio, upperRatio));
  const clmmIlUsd = clmmPrincipal - clmmHodlEquiv;

  const clmmInstantValueUsd = clmmPrincipal;
  const clmmInstantPnlUsd = clmmInstantValueUsd - capitalUsd;
  const clmmMaxFeeCushionUsd = capitalUsd * (effectiveRangeFeeAprPct / 100) * (horizonDays / 365);
  const clmmFeesAccruedUsd = inRange ? clmmMaxFeeCushionUsd : 0;
  const clmmValueUsd = clmmInstantValueUsd + clmmFeesAccruedUsd;

  let clmmBasePct = 50;
  let clmmQuotePct = 50;
  if (r <= pa) {
    clmmBasePct = 100;
    clmmQuotePct = 0;
  } else if (r >= pb) {
    clmmBasePct = 0;
    clmmQuotePct = 100;
  } else {
    const sqrtP = Math.sqrt(r);
    const valBase = (1 / sqrtP - 1 / sqrtPb) * r;
    const valQuote = sqrtP - sqrtPa;
    const tot = Math.max(1e-9, valBase + valQuote);
    clmmBasePct = (valBase / tot) * 100;
    clmmQuotePct = (valQuote / tot) * 100;
  }

  const compositionAlert =
    r <= pa
      ? 'TOXIC CONVERSION: 100% BASE ASSET (0% USDC · Fee accrual halted)'
      : r >= pb
        ? 'UPPER EXIT: 100% QUOTE / USDC (Zero base upside · Fee accrual halted)'
        : `${clmmBasePct.toFixed(0)}% Base / ${clmmQuotePct.toFixed(0)}% Quote (Active fees)`;

  return {
    priceRatio: r,
    inRange,
    hodlValueUsd,
    hodlPnlUsd,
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
    clmmBasePct,
    clmmQuotePct,
    compositionAlert,
  };
}

export function evaluateLpPools(
  pools: SolanaPoolSummary[],
  annualizedVol: number,
  capitalUsd: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): LpPoolEvaluation[] {
  const effMult = clmmEfficiencyMultiplier(lowerRatio, upperRatio);
  const ilStats = expectedHorizonImpermanentLoss(
    annualizedVol,
    horizonDays,
    lowerRatio,
    upperRatio
  );

  return pools.map((p) => {
    const feeRate = p.feeTierBps / 10_000;
    const safeReserve = Math.max(1, p.reserveUsd);
    const actualDailyTurnoverPct = (p.volume24hUsd / safeReserve) * 100;
    const fullRangeFeeAprPct = ((p.volume24hUsd * feeRate) / safeReserve) * 365 * 100;
    const isConcentrated =
      p.dex.includes('clmm') || p.dex.includes('orca') || p.dex.includes('meteora');
    const appliedMult = isConcentrated ? effMult : 1;
    const appliedTimeProb = isConcentrated ? ilStats.timeInRangeProbPct / 100 : 1;
    const effectiveRangeFeeAprPct = fullRangeFeeAprPct * appliedMult * appliedTimeProb;

    const expectedFeeReturnHorizonPct = effectiveRangeFeeAprPct * (horizonDays / 365);
    const activeIlPct = isConcentrated ? ilStats.expectedClmmIlPct : ilStats.expectedCpmmIlPct;
    const netCpmmEdgeVsHodlPct = fullRangeFeeAprPct * (horizonDays / 365) + ilStats.expectedCpmmIlPct;
    const netClmmEdgeVsHodlPct = expectedFeeReturnHorizonPct + activeIlPct;

    const rebalanceDragPct = isConcentrated
      ? computeSigmaCoupledRebalanceDragPct({
          annualizedVol,
          horizonDays,
          lowerRatio,
          upperRatio,
          firstPassageTouchProbPct: ilStats.firstPassageTouchProbPct,
          feeTierBps: p.feeTierBps,
        })
      : 0;

    const expectedLvrCostPct = computeExpectedLvrCostPct(
      annualizedVol,
      horizonDays,
      appliedMult,
      appliedTimeProb * 100
    );
    const netClmmEdgeAfterRebalancePct = netClmmEdgeVsHodlPct - rebalanceDragPct;
    const netClmmEdgeAfterLvrPct = expectedFeeReturnHorizonPct - expectedLvrCostPct - rebalanceDragPct;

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
      clmmEfficiencyMultiplier: appliedMult,
      timeInRangeProbPct: appliedTimeProb * 100,
      effectiveRangeFeeAprPct,
      expectedFeeReturnHorizonPct,
      expectedCpmmIlHorizonPct: ilStats.expectedCpmmIlPct,
      expectedClmmIlHorizonPct: ilStats.expectedClmmIlPct,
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
      breakevenDailyTurnoverPct: computeBreakevenTurnoverPct(
        activeIlPct - rebalanceDragPct,
        p.feeTierBps,
        appliedMult,
        appliedTimeProb * 100,
        horizonDays
      ),
    };
  });
}
