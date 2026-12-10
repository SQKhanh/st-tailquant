import { estimatePeriodsPerYear, sortAndCleanOhlcv } from './ohlcv';
import type { OhlcvBar } from './types';

export interface VolatilityEstimatorReport {
  annualizedVol: number;
  dailyVol: number;
  closeToClosePct: number;
  parkinsonPct: number;
  garmanKlassPct: number;
  yangZhangPct: number;
  activeEstimator: 'YANG_ZHANG' | 'CLOSE_TO_CLOSE';
  efficiencyGainNote: string;
  zeroRangeBarFrac: number;
  barCount: number;
}

const MIN_VOL = 0.002;
const MAX_VOL = 6.0;
const clampVol = (v: number) => Math.min(MAX_VOL, Math.max(MIN_VOL, Number.isFinite(v) ? v : 0.65));

/**
 * Computes Close-to-Close alongside range estimators:
 * - Parkinson (1980): 5.2x efficiency under zero drift
 * - Garman-Klass (1980): 7.4x efficiency with (2*ln2 - 1) bias correction
 * - Yang-Zhang (2000): 14x efficiency invariant to drift & bar-open jumps (O_t != C_{t-1})
 */
export function buildVolatilityProfile(rawBars: OhlcvBar[]): VolatilityEstimatorReport {
  const bars = sortAndCleanOhlcv(rawBars);
  if (bars.length < 5) {
    return {
      annualizedVol: 0.65,
      dailyVol: 0.65 / Math.sqrt(365),
      closeToClosePct: 65,
      parkinsonPct: 65,
      garmanKlassPct: 65,
      yangZhangPct: 65,
      activeEstimator: 'CLOSE_TO_CLOSE',
      efficiencyGainNote: 'Insufficient OHLCV sample (< 5 bars)',
      zeroRangeBarFrac: 0,
      barCount: bars.length,
    };
  }

  const n = bars.length;
  const periodsPerYear = estimatePeriodsPerYear(bars, 3600);
  const annSqrt = Math.sqrt(periodsPerYear);

  const ccRets: number[] = [];
  const openRets: number[] = [];
  const closeOpenRets: number[] = [];
  let parkSum = 0;
  let gkSum = 0;
  let rsSum = 0;
  let zeroRangeCount = 0;

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (b.high <= b.low * 1.00001) zeroRangeCount += 1;

    const hl = Math.log(Math.max(1e-30, b.high) / Math.max(1e-30, b.low));
    const co = Math.log(Math.max(1e-30, b.close) / Math.max(1e-30, b.open));
    const hc = Math.log(Math.max(1e-30, b.high) / Math.max(1e-30, b.close));
    const ho = Math.log(Math.max(1e-30, b.high) / Math.max(1e-30, b.open));
    const lc = Math.log(Math.max(1e-30, b.low) / Math.max(1e-30, b.close));
    const lo = Math.log(Math.max(1e-30, b.low) / Math.max(1e-30, b.open));

    parkSum += hl * hl;
    gkSum += 0.5 * hl * hl - (2 * Math.LN2 - 1) * co * co;
    rsSum += hc * ho + lc * lo;
    closeOpenRets.push(co);

    if (i > 0 && bars[i - 1].close > 0) {
      ccRets.push(Math.log(b.close / bars[i - 1].close));
      openRets.push(Math.log(b.open / bars[i - 1].close));
    }
  }

  const sampleVar = (arr: number[]) => {
    if (arr.length < 2) return 0;
    const m = arr.reduce((a, c) => a + c, 0) / arr.length;
    return arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / (arr.length - 1);
  };

  const ccVol = clampVol(Math.sqrt(Math.max(0, sampleVar(ccRets))) * annSqrt);
  const parkVar = Math.max(0, parkSum / (4 * Math.LN2 * n));
  const parkVol = clampVol(Math.sqrt(parkVar) * annSqrt);

  const gkVar = Math.max(0, gkSum / n);
  const gkVol = clampVol(Math.sqrt(gkVar) * annSqrt);

  const kWeight = 0.34 / (1.34 + (n + 1) / Math.max(1, n - 1));
  const yzBarVar = Math.max(
    0,
    sampleVar(openRets) + kWeight * sampleVar(closeOpenRets) + (1 - kWeight) * (rsSum / n)
  );
  const yzVol = clampVol(Math.sqrt(yzBarVar) * annSqrt);

  const zeroRangeBarFrac = zeroRangeCount / n;
  const useFallbackCc = zeroRangeBarFrac > 0.35;
  const chosenVol = useFallbackCc ? ccVol : yzVol;

  return {
    annualizedVol: chosenVol,
    dailyVol: chosenVol / Math.sqrt(365),
    closeToClosePct: ccVol * 100,
    parkinsonPct: parkVol * 100,
    garmanKlassPct: gkVol * 100,
    yangZhangPct: yzVol * 100,
    activeEstimator: useFallbackCc ? 'CLOSE_TO_CLOSE' : 'YANG_ZHANG',
    efficiencyGainNote: useFallbackCc
      ? 'Thin pool fallback: >35% zero-range bars; using Close-to-Close jump σ'
      : 'Yang-Zhang (14x statistical efficiency over Close-to-Close, drift & jump invariant)',
    zeroRangeBarFrac,
    barCount: n,
  };
}
