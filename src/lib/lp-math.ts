import type { IlCurvePoint, LpPoolEvaluation, OhlcvBar, SolanaPoolSummary } from './types';
import { sortAndCleanOhlcv } from './backtest';

/**
 * Exact Constant-Product AMM Impermanent Loss (CPMM).
 * r = P_1 / P_0 > 0. At r = 2, IL = -0.0571909584 (-5.7191%).
 */
export function cpmmImpermanentLoss(priceRatio: number): number {
  if (!(priceRatio > 0) || !Number.isFinite(priceRatio)) return 0;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Exact Concentrated Liquidity (CLMM / Raydium CLMM / Orca Whirlpool) Impermanent Loss
 * for relative range [lowerRatio, upperRatio] around P_0 = 1.
 */
export function clmmImpermanentLoss(
  priceRatio: number,
  lowerRatio: number,
  upperRatio: number
): number {
  if (!(priceRatio > 0) || !(lowerRatio > 0) || !(upperRatio > lowerRatio)) return 0;
  const pa = Math.min(lowerRatio, 0.999);
  const pb = Math.max(upperRatio, 1.001);
  if (pa >= 1 || pb <= 1) {
    // Fallback if invalid range supplied
    return cpmmImpermanentLoss(priceRatio);
  }

  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);

  // Unit L = 1 at P_0 = 1
  const x0 = 1 - 1 / sqrtPb;
  const y0 = 1 - sqrtPa;
  const vHodl = x0 * priceRatio + y0;
  if (vHodl <= 0) return 0;

  let vLp: number;
  if (priceRatio <= pa) {
    // 100% base token x
    const x1 = 1 / sqrtPa - 1 / sqrtPb;
    vLp = x1 * priceRatio;
  } else if (priceRatio >= pb) {
    // 100% quote token y
    const y1 = sqrtPb - sqrtPa;
    vLp = y1;
  } else {
    const sqrtP = Math.sqrt(priceRatio);
    vLp = 2 * sqrtP - sqrtPa - priceRatio / sqrtPb;
  }

  return vLp / vHodl - 1;
}

/**
 * Capital efficiency multiplier of range [lowerRatio, upperRatio] vs full range [0, inf].
 */
export function clmmEfficiencyMultiplier(lowerRatio: number, upperRatio: number): number {
  if (!(lowerRatio > 0) || !(upperRatio > lowerRatio) || lowerRatio >= 1 || upperRatio <= 1) {
    return 1;
  }
  const denom = 2 - Math.sqrt(lowerRatio) - 1 / Math.sqrt(upperRatio);
  if (denom <= 0.02) return 50;
  return Math.min(50, Math.max(1, 2 / denom));
}

/**
 * Normal CDF approximation (Abramowitz & Stegun 7.1.26)
 */
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t *
      Math.exp(-x * x));
  return 0.5 * (1 + sign * erf);
}

/**
 * Compute annualized realized volatility from CoinGecko OHLCV bars.
 */
export function computeRealizedVolatility(rawBars: OhlcvBar[]): {
  annualizedVol: number;
  dailyVol: number;
  barCount: number;
} {
  const bars = sortAndCleanOhlcv(rawBars);
  if (bars.length < 4) {
    return { annualizedVol: 0.65, dailyVol: 0.65 / Math.sqrt(365), barCount: bars.length };
  }

  const logReturns: number[] = [];
  const dts: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const r = Math.log(bars[i].close / bars[i - 1].close);
    if (Number.isFinite(r)) logReturns.push(r);
    const dt = bars[i].timestamp - bars[i - 1].timestamp;
    if (dt > 0) dts.push(dt);
  }

  if (logReturns.length < 2) {
    return { annualizedVol: 0.65, dailyVol: 0.65 / Math.sqrt(365), barCount: bars.length };
  }

  const mean = logReturns.reduce((a, b) => a + b, 0) / logReturns.length;
  const variance =
    logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
  const barVol = Math.sqrt(variance);

  dts.sort((a, b) => a - b);
  const medianDt = dts.length > 0 ? dts[Math.floor(dts.length / 2)] : 3600;
  const periodsPerYear = (365 * 86400) / Math.max(60, medianDt);
  const annualizedVol = Math.min(6.0, Math.max(0.02, barVol * Math.sqrt(periodsPerYear)));
  const dailyVol = annualizedVol / Math.sqrt(365);

  return { annualizedVol, dailyVol, barCount: bars.length };
}

/**
 * Exact lognormal end-of-horizon range breach probabilities [lowerRatio, upperRatio].
 */
export function computeOutOfRangeBreachProb(
  annualizedVol: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): {
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  outOfRangeProbPct: number;
} {
  const tau = Math.max(1 / 365, horizonDays / 365);
  const sigmaT = Math.max(0.005, annualizedVol * Math.sqrt(tau));
  const drift = -0.5 * sigmaT * sigmaT;
  const pa = Math.min(Math.max(0.02, lowerRatio), 0.999);
  const pb = Math.max(upperRatio, 1.001);

  const zLow = (Math.log(pa) - drift) / sigmaT;
  const zHigh = (Math.log(pb) - drift) / sigmaT;
  const lowerBreachProbPct = Math.min(100, Math.max(0, normalCdf(zLow) * 100));
  const upperBreachProbPct = Math.min(100, Math.max(0, (1 - normalCdf(zHigh)) * 100));
  const outOfRangeProbPct = Math.min(100, lowerBreachProbPct + upperBreachProbPct);

  return { lowerBreachProbPct, upperBreachProbPct, outOfRangeProbPct };
}

/**
 * Numerical expectation under lognormal price dynamics over horizonDays.
 */
export function expectedHorizonImpermanentLoss(
  annualizedVol: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): {
  expectedCpmmIlPct: number;
  expectedClmmIlPct: number;
  timeInRangeProbPct: number;
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  outOfRangeProbPct: number;
} {
  const tau = Math.max(1 / 365, horizonDays / 365);
  const sigmaT = Math.max(0.005, annualizedVol * Math.sqrt(tau));
  const drift = -0.5 * sigmaT * sigmaT;

  // Integrate over standard normal z in [-4.5, 4.5] using 180 midpoint buckets
  const steps = 180;
  const zMin = -4.5;
  const zMax = 4.5;
  const dz = (zMax - zMin) / steps;

  let expCpmm = 0;
  let expClmm = 0;
  let normSum = 0;

  for (let i = 0; i < steps; i++) {
    const z = zMin + (i + 0.5) * dz;
    const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    const w = pdf * dz;
    const ratio = Math.exp(drift + sigmaT * z);
    expCpmm += w * cpmmImpermanentLoss(ratio);
    expClmm += w * clmmImpermanentLoss(ratio, lowerRatio, upperRatio);
    normSum += w;
  }

  const breach = computeOutOfRangeBreachProb(annualizedVol, horizonDays, lowerRatio, upperRatio);
  const endInRange = Math.max(0, 1 - breach.outOfRangeProbPct / 100);
  const timeInRangeProbPct = Math.min(100, Math.max(5, 0.5 * (1 + endInRange) * 100));

  return {
    expectedCpmmIlPct: (expCpmm / normSum) * 100,
    expectedClmmIlPct: (expClmm / normSum) * 100,
    timeInRangeProbPct,
    ...breach,
  };
}

export function buildIlCurve(lowerRatio: number, upperRatio: number): IlCurvePoint[] {
  const ratios = [
    0.25, 0.35, 0.5, 0.65, 0.75, 0.85, 0.92, 1.0, 1.1, 1.25, 1.45, 1.75, 2.0, 2.5, 3.0, 3.5, 4.0,
  ];
  return ratios.map((r) => {
    const cpmmIl = cpmmImpermanentLoss(r);
    const clmmIl = clmmImpermanentLoss(r, lowerRatio, upperRatio);
    const hodlRel = (1 + r) / 2; // 50/50 initial HODL
    return {
      priceRatio: r,
      cpmmIlPct: cpmmIl * 100,
      clmmIlPct: clmmIl * 100,
      hodlReturnPct: (hodlRel - 1) * 100,
      cpmmTotalVsInitialPct: (hodlRel * (1 + cpmmIl) - 1) * 100,
      clmmTotalVsInitialPct: (hodlRel * (1 + clmmIl) - 1) * 100,
    };
  });
}

export function computeBreakevenTurnoverPct(
  expectedIlPct: number,
  feeTierBps: number,
  efficiencyMult: number,
  timeInRangeProbPct: number,
  horizonDays: number
): number {
  const ilMag = Math.abs(expectedIlPct) / 100;
  const days = Math.max(1, horizonDays);
  const feeRate = Math.max(1, feeTierBps) / 10_000;
  const eff = Math.max(1, efficiencyMult);
  const tir = Math.max(0.05, Math.min(1, timeInRangeProbPct / 100));
  const dailyReq = ilMag / days / (feeRate * eff * tir);
  return dailyReq * 100;
}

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

  // 50/50 HODL benchmark
  const hodlValueUsd = capitalUsd * ((1 + r) / 2);
  const hodlPnlUsd = hodlValueUsd - capitalUsd;

  // Full-range CPMM (never goes out-of-range)
  const cpmmIlFrac = cpmmImpermanentLoss(r);
  const cpmmPrincipal = hodlValueUsd * (1 + cpmmIlFrac);
  const cpmmIlUsd = cpmmPrincipal - hodlValueUsd;
  const cpmmFees = capitalUsd * (fullRangeFeeAprPct / 100) * (horizonDays / 365);
  const cpmmValueUsd = cpmmPrincipal + cpmmFees;
  const cpmmPnlUsd = cpmmValueUsd - capitalUsd;

  // Concentrated CLMM matching initial range deposit weights (x0, y0)
  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);
  const x0 = 1 - 1 / sqrtPb;
  const y0 = 1 - sqrtPa;
  const v0 = Math.max(1e-9, x0 + y0);
  const clmmHodlEquiv = capitalUsd * ((x0 * r + y0) / v0);
  const clmmIlFrac = clmmImpermanentLoss(r, lowerRatio, upperRatio);
  const clmmPrincipal = clmmHodlEquiv * (1 + clmmIlFrac);
  const clmmIlUsd = clmmPrincipal - clmmHodlEquiv;

  // Instantaneous shock value (0d fees) vs active in-range accrued fees
  // Strictly halts fee accrual (clmmFeesAccruedUsd = 0) when price breaches [Pa, Pb]!
  const clmmInstantValueUsd = clmmPrincipal;
  const clmmInstantPnlUsd = clmmInstantValueUsd - capitalUsd;
  const clmmMaxFeeCushionUsd = capitalUsd * (effectiveRangeFeeAprPct / 100) * (horizonDays / 365);
  const clmmFeesAccruedUsd = inRange ? clmmMaxFeeCushionUsd : 0;
  const clmmValueUsd = clmmInstantValueUsd + clmmFeesAccruedUsd;
  const clmmPnlUsd = clmmValueUsd - capitalUsd;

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
    cpmmPnlUsd,
    cpmmIlUsd,
    clmmValueUsd,
    clmmPnlUsd,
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
  const {
    expectedCpmmIlPct,
    expectedClmmIlPct,
    timeInRangeProbPct,
    lowerBreachProbPct,
    upperBreachProbPct,
    outOfRangeProbPct,
  } = expectedHorizonImpermanentLoss(annualizedVol, horizonDays, lowerRatio, upperRatio);

  return pools.map((p) => {
    const feeRate = p.feeTierBps / 10_000;
    const safeReserve = Math.max(1, p.reserveUsd);
    const actualDailyTurnoverPct = (p.volume24hUsd / safeReserve) * 100;
    const fullRangeFeeAprPct = ((p.volume24hUsd * feeRate) / safeReserve) * 365 * 100;
    const isConcentrated =
      p.dex.includes('clmm') || p.dex.includes('orca') || p.dex.includes('meteora');
    const appliedMult = isConcentrated ? effMult : 1;
    const appliedTimeProb = isConcentrated ? timeInRangeProbPct / 100 : 1;
    const effectiveRangeFeeAprPct = fullRangeFeeAprPct * appliedMult * appliedTimeProb;

    const expectedFeeReturnHorizonPct = effectiveRangeFeeAprPct * (horizonDays / 365);
    const activeIlPct = isConcentrated ? expectedClmmIlPct : expectedCpmmIlPct;
    const netCpmmEdgeVsHodlPct = fullRangeFeeAprPct * (horizonDays / 365) + expectedCpmmIlPct;
    const netClmmEdgeVsHodlPct = expectedFeeReturnHorizonPct + activeIlPct;

    // Estimated rebalance swap slippage + Solana priority-fee overhead over horizon when concentrated
    const expectedRebalances = isConcentrated
      ? Math.max(0.25, (outOfRangeProbPct / 100) * Math.max(1, horizonDays / 10))
      : 0;
    const singleRebalCostPct = Math.min(1.5, Math.max(0.08, p.feeTierBps / 100 / 2 + 0.05));
    const rebalanceDragPct = expectedRebalances * singleRebalCostPct;
    const netClmmEdgeAfterRebalancePct = netClmmEdgeVsHodlPct - rebalanceDragPct;

    const projectedNetUsd = capitalUsd * (netClmmEdgeAfterRebalancePct / 100);
    const breakevenDailyTurnoverPct = computeBreakevenTurnoverPct(
      activeIlPct - rebalanceDragPct,
      p.feeTierBps,
      appliedMult,
      appliedTimeProb * 100,
      horizonDays
    );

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
      expectedCpmmIlHorizonPct: expectedCpmmIlPct,
      expectedClmmIlHorizonPct: expectedClmmIlPct,
      netCpmmEdgeVsHodlPct,
      netClmmEdgeVsHodlPct,
      rebalanceDragPct,
      netClmmEdgeAfterRebalancePct,
      lowerBreachProbPct,
      upperBreachProbPct,
      outOfRangeProbPct,
      projectedNetUsd,
      actualDailyTurnoverPct,
      breakevenDailyTurnoverPct,
    };
  });
}
