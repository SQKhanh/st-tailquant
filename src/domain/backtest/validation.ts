import { sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import { runBacktest } from './engine';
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
  if (bars.length < 30) {
    return {
      isValid: false,
      reason: 'Need at least 30 OHLCV bars for 60/40 In-Sample / Out-of-Sample validation',
      splitRatioPct: 60,
      isBarCount: bars.length,
      oosBarCount: 0,
      isNetReturnPct: 0,
      oosNetReturnPct: 0,
      isSharpeRatio: 0,
      oosSharpeRatio: 0,
      sharpeDegradationPct: 0,
      overfitRisk: 'MODERATE',
    };
  }

  const splitIdx = Math.floor(bars.length * 0.6);
  const isBars = bars.slice(0, splitIdx);
  const oosBars = bars.slice(splitIdx);

  const isRes = runBacktest(poolAddress, poolName, isBars, params);
  const oosRes = runBacktest(poolAddress, poolName, oosBars, params);

  const denom = Math.max(0.25, Math.abs(isRes.sharpeRatio));
  const sharpeDegradationPct = ((oosRes.sharpeRatio - isRes.sharpeRatio) / denom) * 100;

  let overfitRisk: WalkForwardValidationReport['overfitRisk'] = 'LOW';
  if (
    (isRes.sharpeRatio > 0.4 && oosRes.sharpeRatio < 0) ||
    (isRes.netReturnPct > 2 && oosRes.netReturnPct < -2)
  ) {
    overfitRisk = 'HIGH_OVERFIT';
  } else if (sharpeDegradationPct < -35 || oosRes.sharpeRatio < 0) {
    overfitRisk = 'MODERATE';
  }

  return {
    isValid: true,
    splitRatioPct: 60,
    isBarCount: isBars.length,
    oosBarCount: oosBars.length,
    isNetReturnPct: isRes.netReturnPct,
    oosNetReturnPct: oosRes.netReturnPct,
    isSharpeRatio: isRes.sharpeRatio,
    oosSharpeRatio: oosRes.sharpeRatio,
    sharpeDegradationPct,
    overfitRisk,
  };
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
  const bars = sortAndCleanOhlcv(rawBars);
  const splitIdx = bars.length >= 30 ? Math.floor(bars.length * 0.6) : 0;
  const oosBars = bars.slice(splitIdx);
  const { axisLabel, points } = buildLocalGrid(params.strategy);

  const cells: SensitivityCell[] = points.map((pt) => {
    const subParams: BacktestParams = { ...params, paramOverrides: pt.overrides };
    const fullRes = runBacktest(poolAddress, poolName, bars, subParams);
    const oosRes =
      oosBars.length >= 10 ? runBacktest(poolAddress, poolName, oosBars, subParams) : fullRes;
    return {
      label: pt.label,
      isChampion: pt.isChampion,
      fullNetReturnPct: fullRes.netReturnPct,
      oosNetReturnPct: oosRes.netReturnPct,
      oosSharpeRatio: oosRes.sharpeRatio,
      tradeCount: fullRes.tradeCount,
    };
  });

  const sortedReturns = cells.map((c) => c.oosNetReturnPct).sort((a, b) => a - b);
  const sortedSharpes = cells.map((c) => c.oosSharpeRatio).sort((a, b) => a - b);
  const medianOosReturnPct = sortedReturns[Math.floor(sortedReturns.length / 2)] ?? 0;
  const medianOosSharpe = sortedSharpes[Math.floor(sortedSharpes.length / 2)] ?? 0;
  const positiveOosCount = cells.filter((c) => c.oosNetReturnPct > 0).length;

  const champ = cells.find((c) => c.isChampion) || cells[0];
  const champSign = (champ?.oosNetReturnPct ?? 0) >= 0 ? 1 : -1;
  const sameSignCount = cells.filter((c) =>
    champSign >= 0 ? c.oosNetReturnPct >= 0 : c.oosNetReturnPct < 0
  ).length;
  const spread = Math.abs((sortedReturns[sortedReturns.length - 1] ?? 0) - (sortedReturns[0] ?? 0));

  const stabilityScorePct =
    champSign > 0
      ? Math.round((positiveOosCount / cells.length) * 100)
      : Math.round((sameSignCount / cells.length) * 100 * 0.6);

  let fragilityStatus: ParameterSensitivitySummary['fragilityStatus'] = 'ROBUST';
  if ((champ && champ.oosNetReturnPct > 1 && positiveOosCount <= 3) || spread > 25) {
    fragilityStatus = 'FRAGILE';
  } else if (positiveOosCount <= 5 && champ && champ.oosNetReturnPct > 0) {
    fragilityStatus = 'MODERATE';
  } else if (sameSignCount < 5) {
    fragilityStatus = 'FRAGILE';
  }

  return {
    strategy: params.strategy,
    gridAxisLabel: axisLabel,
    cells,
    positiveOosCount,
    medianOosReturnPct,
    medianOosSharpe,
    stabilityScorePct,
    fragilityStatus,
  };
}
