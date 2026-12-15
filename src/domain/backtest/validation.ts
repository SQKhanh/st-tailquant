import { sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import { runBacktest } from './engine';
import { missingGrid, missingSplit, splitAt, summarizeGrid, summarizeSplit } from './holdout';
import type {
  BacktestParams,
  ParameterSensitivitySummary,
  SensitivityCell,
  StrategyParamOverrides,
  WalkForwardValidationReport,
} from './types';

/**
 * Splits historical OHLCV chronologically into 60% In-Sample (IS) and 40% Out-Of-Sample (OOS)
 * to measure return & Sharpe degradation against unseen data.
 */
export function runWalkForwardValidation(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  params: BacktestParams
): WalkForwardValidationReport {
  const bars = sortAndCleanOhlcv(rawBars);
  const split = splitAt(bars.length);
  if (!split) return missingSplit(bars.length);
  return summarizeSplit(bars.length,
    runBacktest(poolAddress, poolName, bars.slice(0, split), params),
    runBacktest(poolAddress, poolName, bars.slice(split), params));
}

interface GridPoint {
  label: string;
  isChampion: boolean;
  overrides: StrategyParamOverrides;
}

function buildLocalGrid(strategy: BacktestParams['strategy']): {
  axisLabel: string;
  points: GridPoint[];
} {
  if (strategy === 'rsi_reversion') {
    const entries = [28, 32, 36];
    const exits = [62, 68, 74];
    return {
      axisLabel: 'RSI Entry (28 / 32 / 36) × RSI Exit (62 / 68 / 74)',
      points: entries.flatMap((re) =>
        exits.map((rx) => ({
          label: `RSI(${re}/${rx})`,
          isChampion: re === 32 && rx === 68,
          overrides: { rsiEntry: re, rsiExit: rx },
        }))
      ),
    };
  }
  if (strategy === 'donchian_breakout') {
    const entries = [14, 20, 26];
    const exits = [7, 10, 14];
    return {
      axisLabel: 'Breakout Window (14 / 20 / 26) × Channel Exit (7 / 10 / 14)',
      points: entries.flatMap((de) =>
        exits.map((dx) => ({
          label: `DC(${de}/${dx})`,
          isChampion: de === 20 && dx === 10,
          overrides: { donchianEntry: de, donchianExit: dx },
        }))
      ),
    };
  }
  if (strategy === 'zscore_reversion') {
    const entries = [-1.1, -1.35, -1.6];
    const exits = [0.0, 0.25, 0.5];
    return {
      axisLabel: 'Z-Entry (-1.1 / -1.35 / -1.6) × Z-Exit (0.0 / 0.25 / 0.5)',
      points: entries.flatMap((ze) =>
        exits.map((zx) => ({
          label: `Z(${ze}/${zx})`,
          isChampion: ze === -1.35 && zx === 0.25,
          overrides: { zEntry: ze, zExit: zx },
        }))
      ),
    };
  }
  if (strategy === 'volume_regime') {
    const mults = [1.25, 1.5, 1.8];
    const emas = [9, 12, 16];
    return {
      axisLabel: 'Vol Mult (1.25x / 1.5x / 1.8x) × EMA (9 / 12 / 16)',
      points: mults.flatMap((vm) =>
        emas.map((ep) => ({
          label: `${vm}x/E${ep}`,
          isChampion: vm === 1.5 && ep === 12,
          overrides: { volMult: vm, volEmaPeriod: ep },
        }))
      ),
    };
  }
  const fasts = [7, 9, 11];
  const slows = [17, 21, 25];
  return {
    axisLabel: 'Fast EMA (7 / 9 / 11) × Slow EMA (17 / 21 / 25)',
    points: fasts.flatMap((f) =>
      slows.map((s) => ({
        label: `EMA(${f}/${s})`,
        isChampion: f === 9 && s === 21,
        overrides: { emaFast: f, emaSlow: s },
      }))
    ),
  };
}

/**
 * Evaluates a 3x3 parameter stability neighborhood around the active rule on OOS bars
 * to detect sharp cliff-edge overfitting (Bailey / Lopez de Prado stability lens).
 */
export function runParameterSensitivityGrid(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  params: BacktestParams
): ParameterSensitivitySummary {
  const { strategy } = params;
  if (strategy === 'buy_and_hold') {
    return missingGrid(strategy);
  }
  const bars = sortAndCleanOhlcv(rawBars);
  const split = splitAt(bars.length);
  const { axisLabel, points } = buildLocalGrid(strategy);
  const trials = points.map(pt => {
    const settings = { ...params, paramOverrides: pt.overrides };
    const { netReturnPct, sharpeRatio } = runBacktest(poolAddress, poolName, bars, settings);
    return { pt, settings, netReturnPct, sharpeRatio };
  });

  // Preserve the existing multiple-testing calibration, never call it unseen data.
  if (!split) {
    return missingGrid(strategy, trials.map(t => t.sharpeRatio));
  }
  const oosBars = bars.slice(split);
  const cells: SensitivityCell[] = trials.map(({ pt, settings, netReturnPct }) => {
    const oos = runBacktest(poolAddress, poolName, oosBars, settings);
    return {
      label: pt.label, isChampion: pt.isChampion, fullNetReturnPct: netReturnPct,
      oosNetReturnPct: oos.tradeCount ? oos.netReturnPct : null,
      oosSharpeRatio: oos.tradeCount ? oos.sharpeRatio : null,
      tradeCount: oos.tradeCount,
    };
  });
  return summarizeGrid(strategy, axisLabel, cells);
}
