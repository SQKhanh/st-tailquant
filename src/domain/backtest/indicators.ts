import type { OhlcvBar } from '../shared/types';
import type { BacktestStrategyId, StrategyParamOverrides } from './types';

export function computeEma(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const safePeriod = Math.max(2, Math.round(period));
  const k = 2 / (safePeriod + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

export function computeRsi(values: number[], period = 14): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(50);
  if (n < 3) return out;
  const p = Math.max(2, Math.round(period));
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < n; i++) {
    const delta = values[i] - values[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    if (i <= p) {
      avgGain += gain / p;
      avgLoss += loss / p;
      if (i === p) {
        out[i] = avgLoss <= 1e-12 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
      }
    } else {
      avgGain = (avgGain * (p - 1) + gain) / p;
      avgLoss = (avgLoss * (p - 1) + loss) / p;
      out[i] = avgLoss <= 1e-12 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
  }
  return out;
}

export function computeRollingStats(
  values: number[],
  lookback: number
): { mean: number[]; std: number[] } {
  const safeLookback = Math.max(2, Math.round(lookback));
  const mean = new Array<number>(values.length).fill(0);
  const std = new Array<number>(values.length).fill(0);
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - safeLookback + 1);
    const slice = values.slice(start, i + 1);
    const m = slice.reduce((a, b) => a + b, 0) / slice.length;
    mean[i] = m;
    if (slice.length > 1) {
      const variance = slice.reduce((acc, x) => acc + (x - m) ** 2, 0) / (slice.length - 1);
      std[i] = Math.sqrt(variance);
    }
  }
  return { mean, std };
}

export function computeRollingAvg(values: number[], lookback: number): number[] {
  const safeLookback = Math.max(2, Math.round(lookback));
  const out = new Array<number>(values.length).fill(0);
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - safeLookback + 1);
    const slice = values.slice(start, i + 1);
    out[i] = slice.reduce((a, b) => a + b, 0) / slice.length;
  }
  return out;
}

function computePriorExtrema(bars: OhlcvBar[], entryPeriod: number, exitPeriod: number) {
  const n = bars.length;
  const highMax = new Array<number>(n).fill(Number.POSITIVE_INFINITY);
  const lowMin = new Array<number>(n).fill(0);
  const eLb = Math.max(2, Math.round(entryPeriod));
  const xLb = Math.max(2, Math.round(exitPeriod));
  for (let i = 1; i < n; i++) {
    let hi = 0;
    for (let j = Math.max(0, i - eLb); j < i; j++) hi = Math.max(hi, bars[j].high);
    highMax[i] = hi > 0 ? hi : bars[i - 1].close;

    let lo = Number.POSITIVE_INFINITY;
    for (let j = Math.max(0, i - xLb); j < i; j++) lo = Math.min(lo, bars[j].low);
    lowMin[i] = Number.isFinite(lo) ? lo : bars[i - 1].close;
  }
  return { donchianHigh: highMax, donchianLow: lowMin };
}

export interface StrategyIndicatorSeries {
  emaFast: number[];
  emaSlow: number[];
  volEma: number[];
  rsi: number[];
  donchianHigh: number[];
  donchianLow: number[];
  zMean: number[];
  zStd: number[];
  volAvg: number[];
  rsiEntry: number;
  rsiExit: number;
  zEntry: number;
  zExit: number;
  volMult: number;
}

export function buildStrategyIndicators(
  bars: OhlcvBar[],
  overrides?: StrategyParamOverrides
): StrategyIndicatorSeries {
  const closes = bars.map((b) => b.close);
  const volumes = bars.map((b) => b.volume);
  const stats = computeRollingStats(closes, overrides?.zLookback ?? 20);
  const donchian = computePriorExtrema(
    bars,
    overrides?.donchianEntry ?? 20,
    overrides?.donchianExit ?? 10
  );
  return {
    emaFast: computeEma(closes, overrides?.emaFast ?? 9),
    emaSlow: computeEma(closes, overrides?.emaSlow ?? 21),
    volEma: computeEma(closes, overrides?.volEmaPeriod ?? 12),
    rsi: computeRsi(closes, 14),
    ...donchian,
    zMean: stats.mean,
    zStd: stats.std,
    volAvg: computeRollingAvg(volumes, overrides?.volLookback ?? 20),
    rsiEntry: overrides?.rsiEntry ?? 32,
    rsiExit: overrides?.rsiExit ?? 68,
    zEntry: overrides?.zEntry ?? -1.35,
    zExit: overrides?.zExit ?? 0.25,
    volMult: overrides?.volMult ?? 1.5,
  };
}

export function evaluateEntryExit(
  strategy: BacktestStrategyId,
  i: number,
  bars: OhlcvBar[],
  indicators: StrategyIndicatorSeries
): { enter: boolean; exit: boolean } {
  if (strategy === 'buy_and_hold') {
    return { enter: i === 0, exit: false };
  }
  if (i < 5) return { enter: false, exit: false };
  const c = bars[i].close;
  const prevC = bars[i - 1].close;

  if (strategy === 'ema_breakout') {
    return {
      enter: indicators.emaFast[i] > indicators.emaSlow[i] && c > prevC,
      exit: indicators.emaFast[i] < indicators.emaSlow[i],
    };
  }
  if (strategy === 'rsi_reversion') {
    return {
      enter: i >= 14 && indicators.rsi[i] <= indicators.rsiEntry,
      exit: i >= 14 && indicators.rsi[i] >= indicators.rsiExit,
    };
  }
  if (strategy === 'donchian_breakout') {
    return {
      enter: i >= 10 && c > indicators.donchianHigh[i],
      exit: i >= 10 && c < indicators.donchianLow[i],
    };
  }
  if (strategy === 'zscore_reversion') {
    const sd = indicators.zStd[i];
    const z = sd > 0 ? (c - indicators.zMean[i]) / sd : 0;
    return { enter: z <= indicators.zEntry, exit: z >= indicators.zExit };
  }

  const volRatio = indicators.volAvg[i] > 0 ? bars[i].volume / indicators.volAvg[i] : 0;
  return {
    enter: volRatio >= indicators.volMult && c > indicators.volEma[i],
    exit: c < indicators.volEma[i] * 0.992,
  };
}
