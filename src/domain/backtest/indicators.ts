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

export interface StrategyIndicatorSeries {
  emaFast: number[];
  emaSlow: number[];
  volEma: number[];
  zMean: number[];
  zStd: number[];
  volAvg: number[];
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
  return {
    emaFast: computeEma(closes, overrides?.emaFast ?? 9),
    emaSlow: computeEma(closes, overrides?.emaSlow ?? 21),
    volEma: computeEma(closes, overrides?.volEmaPeriod ?? 12),
    ...(() => {
      const stats = computeRollingStats(closes, overrides?.zLookback ?? 20);
      return { zMean: stats.mean, zStd: stats.std };
    })(),
    volAvg: computeRollingAvg(volumes, overrides?.volLookback ?? 20),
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
  if (i < 5) return { enter: false, exit: false };
  const c = bars[i].close;
  const prevC = bars[i - 1].close;

  if (strategy === 'ema_breakout') {
    const enter = indicators.emaFast[i] > indicators.emaSlow[i] && c > prevC;
    const exit = indicators.emaFast[i] < indicators.emaSlow[i];
    return { enter, exit };
  }

  if (strategy === 'zscore_reversion') {
    const sd = indicators.zStd[i];
    const z = sd > 0 ? (c - indicators.zMean[i]) / sd : 0;
    return {
      enter: z <= indicators.zEntry,
      exit: z >= indicators.zExit,
    };
  }

  const volRatio = indicators.volAvg[i] > 0 ? bars[i].volume / indicators.volAvg[i] : 0;
  return {
    enter: volRatio >= indicators.volMult && c > indicators.volEma[i],
    exit: c < indicators.volEma[i] * 0.992,
  };
}
