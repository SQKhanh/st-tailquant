import { normCdf } from '../shared/gaussian';
import { estimatePeriodsPerYear, sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import type { IlCurvePoint } from './types';

export const normalCdf = normCdf;

export function cpmmImpermanentLoss(priceRatio: number): number {
  if (!(priceRatio > 0) || !Number.isFinite(priceRatio)) return 0;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Exact Uniswap v3 / Orca / Raydium CLMM valuation at relative price r = P_1 / P_0
 * supporting symmetric, asymmetric, tight (±1%), AND single-sided out-of-range [Pa, Pb].
 */
export function evaluateClmmRatio(
  priceRatio: number,
  lowerRatio: number,
  upperRatio: number
): {
  il: number;
  vLp: number;
  vHodl: number;
  v0: number;
  baseWeightPct: number;
  quoteWeightPct: number;
} {
  const pa = Math.max(0.01, lowerRatio);
  const pb = Math.max(pa + 0.0005, upperRatio);
  const sqrtPa = Math.sqrt(pa);
  const sqrtPb = Math.sqrt(pb);

  // Initial quantities (x0 Base, y0 Quote) held per unit liquidity L = 1 at P_0 = 1
  const x0 = 1 >= pb ? 0 : 1 <= pa ? 1 / sqrtPa - 1 / sqrtPb : 1 - 1 / sqrtPb;
  const y0 = 1 <= pa ? 0 : 1 >= pb ? sqrtPb - sqrtPa : 1 - sqrtPa;
  const v0 = Math.max(1e-12, x0 + y0);
  const vHodl = Math.max(1e-12, x0 * priceRatio + y0);

  let baseNow = 0;
  let quoteNow = 0;
  if (priceRatio <= pa) {
    baseNow = (1 / sqrtPa - 1 / sqrtPb) * priceRatio;
  } else if (priceRatio >= pb) {
    quoteNow = sqrtPb - sqrtPa;
  } else {
    const sqrtP = Math.sqrt(priceRatio);
    baseNow = (1 / sqrtP - 1 / sqrtPb) * priceRatio;
    quoteNow = sqrtP - sqrtPa;
  }

  const vLp = Math.max(0, baseNow + quoteNow);
  const il = vLp / vHodl - 1;
  const baseWeightPct = vLp > 0 ? (baseNow / vLp) * 100 : priceRatio <= pa ? 100 : 0;
  return {
    il,
    vLp,
    vHodl,
    v0,
    baseWeightPct,
    quoteWeightPct: 100 - baseWeightPct,
  };
}

export function clmmImpermanentLoss(
  priceRatio: number,
  lowerRatio: number,
  upperRatio: number
): number {
  if (!(priceRatio > 0) || !(lowerRatio > 0) || !(upperRatio > lowerRatio)) return 0;
  return evaluateClmmRatio(priceRatio, lowerRatio, upperRatio).il;
}

export function clmmEfficiencyMultiplier(lowerRatio: number, upperRatio: number): number {
  if (!(lowerRatio > 0) || !(upperRatio > lowerRatio)) return 1;
  const pa = Math.max(0.01, lowerRatio);
  const pb = Math.max(pa + 0.0005, upperRatio);
  if (pa >= 1 || pb <= 1) {
    const { v0 } = evaluateClmmRatio(1, pa, pb);
    return Math.min(200, Math.max(1, 2 / Math.max(0.01, v0)));
  }
  const denom = 2 - Math.sqrt(pa) - 1 / Math.sqrt(pb);
  if (denom <= 0.01) return 200;
  return Math.min(200, Math.max(1, 2 / denom));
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
  const variance = logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
  const barVol = Math.sqrt(variance);
  const periodsPerYear = estimatePeriodsPerYear(bars, 3600);
  const annualizedVol = Math.min(6.0, Math.max(0.02, barVol * Math.sqrt(periodsPerYear)));
  return { annualizedVol, dailyVol: annualizedVol / Math.sqrt(365), barCount: bars.length };
}

export function buildIlCurve(lowerRatio: number, upperRatio: number): IlCurvePoint[] {
  const ratios = [
    0.2, 0.35, 0.5, 0.65, 0.75, 0.85, 0.92, 0.99, 1.0, 1.01, 1.1, 1.25, 1.5, 2.0, 2.5, 3.0,
  ];
  return ratios.map((r) => {
    const cpmmIl = cpmmImpermanentLoss(r);
    const hodlCpmmRel = (1 + r) / 2;
    const clmm = evaluateClmmRatio(r, lowerRatio, upperRatio);
    const clmmHodlRel = clmm.vHodl / clmm.v0;
    return {
      priceRatio: r,
      cpmmIlPct: cpmmIl * 100,
      clmmIlPct: clmm.il * 100,
      hodlReturnPct: (clmmHodlRel - 1) * 100,
      cpmmTotalVsInitialPct: (hodlCpmmRel * (1 + cpmmIl) - 1) * 100,
      clmmTotalVsInitialPct: (clmm.vLp / clmm.v0 - 1) * 100,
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
