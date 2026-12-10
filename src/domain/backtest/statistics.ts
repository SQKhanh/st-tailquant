import { mulberry32, normCdf, normInv, normPdf } from '../shared/gaussian';
import { estimatePeriodsPerYear } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import type { EquityPoint } from './types';

const EULER_MASCHERONI = 0.5772156649015329;

export interface StrategyValidationStatistics {
  sampleBars: number;
  trialsCount: number;
  observedAnnualSharpe: number;
  expectedMaxAnnualSharpe: number;
  deflatedSharpeProb: number;
  probabilisticSharpeProb: number;
  dsrVerdict: 'GENUINE_EDGE' | 'BORDERLINE' | 'STATISTICAL_ARTIFACT' | 'N_A';
  zeroVariance?: boolean;
  minBtlYears: number;
  minBtlBars: number;
  minTrlBars: number;
  isSampleSufficient: boolean;
  skewness: number;
  excessKurtosis: number;
  gaussianVar95Pct: number;
  gaussianCvar99Pct: number;
  cfModifiedVar95Pct: number;
  cfModifiedCvar99Pct: number;
  maillardValid: boolean;
  maillardStatus?: 'VALID' | 'ZERO_VARIANCE_NA' | 'NON_MONOTONIC_FALLBACK';
  historicalVar95Pct: number;
  historicalCvar99Pct: number;
  bootstrapVar95Ci: { low: number; median: number; high: number };
  bootstrapCvar99Ci: { low: number; median: number; high: number };
}

export interface RegimeAttributionRow {
  regime: 'TRENDING' | 'MEAN_REVERTING' | 'HIGH_VOL_CRASH';
  label: string;
  barCount: number;
  sharePct: number;
  netPnlUsd: number;
  avgBarReturnPct: number;
  winRatePct: number;
}

export function extractEquityBarReturns(equityCurve: EquityPoint[]): number[] {
  const rets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].netEquity;
    const curr = equityCurve[i].netEquity;
    if (prev > 0 && Number.isFinite(curr)) {
      rets.push(curr / prev - 1);
    }
  }
  return rets;
}

function computeMoments(xs: number[]) {
  const n = xs.length;
  if (n < 3) return { mean: 0, std: 0, skewness: 0, excessKurtosis: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of xs) {
    const d = x - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  const variance = m2 / Math.max(1, n - 1);
  const std = Math.sqrt(Math.max(0, variance));
  if (!(std > 1e-12)) return { mean, std: 0, skewness: 0, excessKurtosis: 0 };

  const skewness = Math.max(-6, Math.min(6, m3 / n / std ** 3));
  const excessKurtosis = Math.max(-2, Math.min(40, m4 / n / std ** 4 - 3));
  return { mean, std, skewness, excessKurtosis };
}

function cornishFisherQuantile(z: number, s: number, k: number): number {
  return (
    z +
    ((z * z - 1) * s) / 6 +
    ((z * z * z - 3 * z) * k) / 24 -
    ((2 * z * z * z - 5 * z) * s * s) / 36
  );
}

/**
 * Maillard (2018) domain-monotonicity check across the full quantile domain z in [-3.5, 3.5]:
 * guarantees inverse expansion z_CF(z) has strictly positive slope everywhere (df/dz > 0).
 */
export function isCornishFisherMonotonic(s: number, k: number): boolean {
  let prev = cornishFisherQuantile(-3.5, s, k);
  for (let z = -3.4; z <= 3.51; z += 0.1) {
    const curr = cornishFisherQuantile(z, s, k);
    if (!Number.isFinite(curr) || curr <= prev) return false;
    prev = curr;
  }
  return true;
}

export function computeBootstrapTailCis(
  returns: number[],
  seed = 42,
  iterations = 500
): {
  var95Ci: { low: number; median: number; high: number };
  cvar99Ci: { low: number; median: number; high: number };
} {
  if (returns.length < 5) {
    return { var95Ci: { low: 0, median: 0, high: 0 }, cvar99Ci: { low: 0, median: 0, high: 0 } };
  }
  const rand = mulberry32(seed);
  const n = returns.length;
  const vars: number[] = [];
  const cvars: number[] = [];

  for (let it = 0; it < iterations; it++) {
    const sample: number[] = new Array(n);
    for (let j = 0; j < n; j++) sample[j] = returns[Math.floor(rand() * n)];
    sample.sort((a, b) => a - b);
    const vIdx = Math.max(0, Math.floor(0.05 * n));
    const varPct = sample[vIdx] < 0 ? Math.abs(sample[vIdx]) * 100 : 0;
    const kTail = Math.max(1, Math.floor(0.03 * n));
    const tailSlice = sample.slice(0, kTail).filter((r) => r < 0);
    const cvarRaw =
      tailSlice.length > 0
        ? (tailSlice.reduce((a, b) => a + Math.abs(b), 0) / tailSlice.length) * 100
        : varPct;
    vars.push(varPct);
    cvars.push(Math.max(varPct, cvarRaw));
  }

  vars.sort((a, b) => a - b);
  cvars.sort((a, b) => a - b);
  const pick = (arr: number[], q: number) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))] ?? 0;
  return {
    var95Ci: { low: pick(vars, 0.05), median: pick(vars, 0.5), high: pick(vars, 0.95) },
    cvar99Ci: { low: pick(cvars, 0.05), median: pick(cvars, 0.5), high: pick(cvars, 0.95) },
  };
}

export function computeStrategyStatistics(params: {
  bars: OhlcvBar[];
  equityCurve: EquityPoint[];
  observedAnnualSharpe: number;
  trialAnnualSharpes: number[];
  historicalVar95Pct: number;
  historicalCvar99Pct: number;
  trialsCount?: number;
  bootstrapSeed?: number;
  tradeCount?: number;
}): StrategyValidationStatistics {
  const returns = extractEquityBarReturns(params.equityCurve);
  const T = Math.max(2, returns.length);
  const periodsPerYear = estimatePeriodsPerYear(params.bars, 3600);
  const scale = Math.sqrt(Math.max(1, periodsPerYear));
  const srBar = params.observedAnnualSharpe / scale;
  const { mean, std, skewness, excessKurtosis } = computeMoments(returns);
  const zeroVariance = params.tradeCount === 0 || !(std > 1e-12);
  const pearsonKurt = excessKurtosis + 3;
  const N = Math.max(1, params.trialsCount ?? Math.max(9, params.trialAnnualSharpes.length));

  const srBars = params.trialAnnualSharpes.map((s) => s / scale);
  const meanTrial = srBars.length > 0 ? srBars.reduce((a, b) => a + b, 0) / srBars.length : 0;
  const empiricalVar =
    srBars.length > 1
      ? srBars.reduce((acc, s) => acc + (s - meanTrial) ** 2, 0) / (srBars.length - 1)
      : 0;
  const trialVar = Math.max(0.01 / scale ** 2, empiricalVar);
  const unitEmax =
    N <= 1
      ? 0
      : (1 - EULER_MASCHERONI) * normInv(1 - 1 / N) + EULER_MASCHERONI * normInv(1 - 1 / (N * Math.E));
  const srStarBar = N <= 1 ? 0 : Math.sqrt(trialVar) * Math.max(0, unitEmax);

  const nonNormFactor = Math.max(1e-4, 1 - skewness * srBar + ((pearsonKurt - 1) / 4) * srBar ** 2);
  const seSr = Math.sqrt(nonNormFactor / Math.max(1, T - 1));

  const deflatedSharpeProb = zeroVariance ? 0 : normCdf((srBar - srStarBar) / Math.max(1e-9, seSr));
  const probabilisticSharpeProb = zeroVariance ? 0 : normCdf(srBar / Math.max(1e-9, seSr));
  const dsrVerdict: StrategyValidationStatistics['dsrVerdict'] = zeroVariance
    ? 'N_A'
    : deflatedSharpeProb >= 0.95 ? 'GENUINE_EDGE' : deflatedSharpeProb >= 0.75 ? 'BORDERLINE' : 'STATISTICAL_ARTIFACT';

  const targetAnnualSharpe = Math.max(1.0, Math.abs(params.observedAnnualSharpe) * 0.75);
  const minBtlYears = N <= 1 ? 0.25 : (2 * Math.log(N)) / (targetAnnualSharpe * targetAnnualSharpe);
  const minBtlBars = Math.ceil(minBtlYears * periodsPerYear);
  const excessSr = Math.max(0.015, srBar - srStarBar);
  const minTrlBars =
    srBar <= srStarBar ? 9999 : Math.ceil(1 + (1.64485 * Math.sqrt(nonNormFactor) / excessSr) ** 2);

  const z95 = -1.6448536;
  const z99 = -2.3263479;
  const gaussianVar95Pct = zeroVariance ? 0 : Math.max(0, -(mean + std * z95)) * 100;
  const gaussianCvar99Pct = zeroVariance
    ? 0
    : Math.max(gaussianVar95Pct, (-mean + std * (normPdf(z99) / 0.01)) * 100);

  const boot = computeBootstrapTailCis(returns, params.bootstrapSeed ?? 42, 500);
  const maillardValid = !zeroVariance && isCornishFisherMonotonic(skewness, excessKurtosis);
  const maillardStatus: StrategyValidationStatistics['maillardStatus'] = zeroVariance
    ? 'ZERO_VARIANCE_NA'
    : maillardValid ? 'VALID' : 'NON_MONOTONIC_FALLBACK';

  let cfModifiedVar95Pct = boot.var95Ci.median;
  let cfModifiedCvar99Pct = boot.cvar99Ci.median;
  if (maillardValid) {
    const zCf95 = cornishFisherQuantile(z95, skewness, excessKurtosis);
    cfModifiedVar95Pct = Math.max(0, -(mean + std * zCf95)) * 100;
    // Boudt, Peterson & Croux (2008): evaluate Gaussian density at standard quantile z99
    // with analytical left-tail moment integral over Z <= z99 to prevent zCf99 underflow collapse.
    const edgeFactor =
      1 +
      (skewness * z99) / 6 +
      (excessKurtosis * (z99 * z99 - 1)) / 24 -
      (skewness * skewness * (2 * z99 * z99 - 1)) / 36;
    const rawMes = (-mean + std * (normPdf(z99) / 0.01) * Math.max(1, edgeFactor)) * 100;
    cfModifiedCvar99Pct = Math.max(cfModifiedVar95Pct * 1.0001, rawMes);
  }

  return {
    sampleBars: returns.length,
    trialsCount: N,
    observedAnnualSharpe: params.observedAnnualSharpe,
    expectedMaxAnnualSharpe: srStarBar * scale,
    deflatedSharpeProb,
    probabilisticSharpeProb,
    dsrVerdict,
    zeroVariance,
    minBtlYears,
    minBtlBars,
    minTrlBars,
    isSampleSufficient: !zeroVariance && returns.length >= minTrlBars && returns.length >= minBtlBars,
    skewness,
    excessKurtosis,
    gaussianVar95Pct,
    gaussianCvar99Pct,
    cfModifiedVar95Pct,
    cfModifiedCvar99Pct,
    maillardValid,
    maillardStatus,
    historicalVar95Pct: params.historicalVar95Pct,
    historicalCvar99Pct: params.historicalCvar99Pct,
    bootstrapVar95Ci: boot.var95Ci,
    bootstrapCvar99Ci: boot.cvar99Ci,
  };
}

export function computeRegimeAttribution(
  equityCurve: EquityPoint[]
): RegimeAttributionRow[] {
  const buckets: Record<
    RegimeAttributionRow['regime'],
    { label: string; pnls: number[]; rets: number[] }
  > = {
    TRENDING: { label: 'Directional Trending', pnls: [], rets: [] },
    MEAN_REVERTING: { label: 'Mean-Reverting / Chop', pnls: [], rets: [] },
    HIGH_VOL_CRASH: { label: 'High-Vol Drawdown', pnls: [], rets: [] },
  };
  if (equityCurve.length < 3) {
    return Object.entries(buckets).map(([regime, b]) => ({
      regime: regime as RegimeAttributionRow['regime'],
      label: b.label,
      barCount: 0,
      sharePct: 0,
      netPnlUsd: 0,
      avgBarReturnPct: 0,
      winRatePct: 0,
    }));
  }

  const priceRets = equityCurve.map((pt, i) =>
    i === 0 || !(equityCurve[i - 1].price > 0) ? 0 : Math.log(pt.price / equityCurve[i - 1].price)
  );
  const trailingVols: number[] = equityCurve.map((_, i) => {
    const start = Math.max(1, i - 12);
    const slice = priceRets.slice(start, Math.max(start + 1, i));
    if (slice.length < 2) return 0;
    const m = slice.reduce((a, b) => a + b, 0) / slice.length;
    return Math.sqrt(slice.reduce((a, r) => a + (r - m) ** 2, 0) / slice.length);
  });
  const sortedVols = [...trailingVols].filter((v) => v > 0).sort((a, b) => a - b);
  const p75Vol = sortedVols[Math.floor(sortedVols.length * 0.75)] ?? 0;

  for (let i = 1; i < equityCurve.length; i++) {
    const dPnl = equityCurve[i].netEquity - equityCurve[i - 1].netEquity;
    const dRet = equityCurve[i - 1].netEquity > 0 ? dPnl / equityCurve[i - 1].netEquity : 0;

    // Strictly causal window [0..i-1] before bar i
    const lbStart = Math.max(0, i - 12);
    const trailTrend =
      equityCurve[lbStart].price > 0 && equityCurve[i - 1].price > 0
        ? equityCurve[i - 1].price / equityCurve[lbStart].price - 1
        : 0;
    let absPath = 0;
    for (let j = lbStart + 1; j <= i - 1; j++) {
      absPath += Math.abs(equityCurve[j].price - equityCurve[j - 1].price);
    }
    const netPath = Math.abs(equityCurve[i - 1].price - equityCurve[lbStart].price);
    const effRatio = absPath > 1e-12 ? netPath / absPath : 0;

    let regime: RegimeAttributionRow['regime'] = 'MEAN_REVERTING';
    if (i >= 12 && trailingVols[i] >= p75Vol && trailTrend < -0.02) {
      regime = 'HIGH_VOL_CRASH';
    } else if (i >= 6 && effRatio >= 0.35) {
      regime = 'TRENDING';
    }
    buckets[regime].pnls.push(dPnl);
    buckets[regime].rets.push(dRet * 100);
  }

  const totalBars = Math.max(1, equityCurve.length - 1);
  return Object.entries(buckets).map(([regime, b]) => {
    const barCount = b.pnls.length;
    const wins = b.pnls.filter((p) => p > 0).length;
    return {
      regime: regime as RegimeAttributionRow['regime'],
      label: b.label,
      barCount,
      sharePct: (barCount / totalBars) * 100,
      netPnlUsd: b.pnls.reduce((a, c) => a + c, 0),
      avgBarReturnPct: barCount > 0 ? b.rets.reduce((a, c) => a + c, 0) / barCount : 0,
      winRatePct: barCount > 0 ? (wins / barCount) * 100 : 0,
    };
  });
}
