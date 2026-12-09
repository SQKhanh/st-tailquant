import { estimatePeriodsPerYear, sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import type { IlCurvePoint } from './types';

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
    return cpmmImpermanentLoss(priceRatio);
  }

  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);
  const x0 = 1 - 1 / sqrtPb;
  const y0 = 1 - sqrtPa;
  const vHodl = x0 * priceRatio + y0;
  if (vHodl <= 0) return 0;

  let vLp: number;
  if (priceRatio <= pa) {
    vLp = (1 / sqrtPa - 1 / sqrtPb) * priceRatio;
  } else if (priceRatio >= pb) {
    vLp = sqrtPb - sqrtPa;
  } else {
    const sqrtP = Math.sqrt(priceRatio);
    vLp = 2 * sqrtP - sqrtPa - priceRatio / sqrtPb;
  }

  return vLp / vHodl - 1;
}

export function clmmEfficiencyMultiplier(lowerRatio: number, upperRatio: number): number {
  if (!(lowerRatio > 0) || !(upperRatio > lowerRatio) || lowerRatio >= 1 || upperRatio <= 1) {
    return 1;
  }
  const denom = 2 - Math.sqrt(lowerRatio) - 1 / Math.sqrt(upperRatio);
  if (denom <= 0.02) return 50;
  return Math.min(50, Math.max(1, 2 / denom));
}

export function normalCdf(z: number): number {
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
  for (let i = 1; i < bars.length; i++) {
    const r = Math.log(bars[i].close / bars[i - 1].close);
    if (Number.isFinite(r)) logReturns.push(r);
  }
  if (logReturns.length < 2) {
    return { annualizedVol: 0.65, dailyVol: 0.65 / Math.sqrt(365), barCount: bars.length };
  }

  const mean = logReturns.reduce((a, b) => a + b, 0) / logReturns.length;
  const variance =
    logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
  const barVol = Math.sqrt(variance);
  const periodsPerYear = estimatePeriodsPerYear(bars, 3600);
  const annualizedVol = Math.min(6.0, Math.max(0.02, barVol * Math.sqrt(periodsPerYear)));
  return { annualizedVol, dailyVol: annualizedVol / Math.sqrt(365), barCount: bars.length };
}

export function buildIlCurve(lowerRatio: number, upperRatio: number): IlCurvePoint[] {
  const ratios = [
    0.25, 0.35, 0.5, 0.65, 0.75, 0.85, 0.92, 1.0, 1.1, 1.25, 1.45, 1.75, 2.0, 2.5, 3.0, 3.5, 4.0,
  ];
  return ratios.map((r) => {
    const cpmmIl = cpmmImpermanentLoss(r);
    const clmmIl = clmmImpermanentLoss(r, lowerRatio, upperRatio);
    const hodlRel = (1 + r) / 2;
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
  return (ilMag / days / (feeRate * eff * tir)) * 100;
}
