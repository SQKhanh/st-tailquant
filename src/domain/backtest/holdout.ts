import type {
  BacktestStrategyId, ParameterSensitivitySummary, SensitivityCell, WalkForwardValidationReport,
} from './types';

const MIN_SPLIT_BARS = 30;
export const splitAt = (n: number) => (!Number.isFinite(n) || n < MIN_SPLIT_BARS ? 0 : Math.floor(n * 0.6));

export function missingSplit(n: number | null): WalkForwardValidationReport {
  const finite = n !== null && Number.isFinite(n) ? n : null;
  const short = finite !== null && finite < MIN_SPLIT_BARS;
  return {
    status: short ? 'insufficient' : 'unavailable',
    isValid: false,
    reason: short
      ? finite + ' of ' + MIN_SPLIT_BARS + ' bars required. No out-of-sample test was run.'
      : 'The split could not be verified. Run the audit again.',
    splitRatioPct: 60, availableBarCount: finite, isBarCount: 0, oosBarCount: 0,
    isTradeCount: null, oosTradeCount: null, isNetReturnPct: null, oosNetReturnPct: null,
    isSharpeRatio: null, oosSharpeRatio: null, sharpeDegradationPct: null, overfitRisk: 'N_A',
  };
}

interface WindowResult {
  tradeCount: number | null;
  netReturnPct: number | null;
  sharpeRatio: number | null;
}

function validWindow(r: WindowResult, bars: number) {
  const count = r.tradeCount;
  return count !== null && Number.isSafeInteger(count) && count >= 0 && count <= bars &&
    (!count || (Number.isFinite(r.netReturnPct) && Number.isFinite(r.sharpeRatio)));
}

// Shared by the engine and the decoder of cached responses. Never infer
// participation from a return: a real trade can break even after costs.
export function summarizeSplit(n: number, first: WindowResult, last: WindowResult): WalkForwardValidationReport {
  const split = splitAt(n);
  if (!split || !validWindow(first, split) || !validWindow(last, n - split)) return missingSplit(n);
  const measured = Boolean(first.tradeCount && last.tradeCount);
  const report: WalkForwardValidationReport = {
    status: measured ? 'measured' : 'no-trades', isValid: true,
    availableBarCount: n, splitRatioPct: 60, isBarCount: split, oosBarCount: n - split,
    isTradeCount: first.tradeCount, oosTradeCount: last.tradeCount,
    isNetReturnPct: first.tradeCount ? first.netReturnPct : null,
    oosNetReturnPct: last.tradeCount ? last.netReturnPct : null,
    isSharpeRatio: first.tradeCount ? first.sharpeRatio : null,
    oosSharpeRatio: last.tradeCount ? last.sharpeRatio : null,
    sharpeDegradationPct: null, overfitRisk: 'N_A',
  };
  const { isNetReturnPct: a, oosNetReturnPct: b, isSharpeRatio: sr, oosSharpeRatio: out } = report;
  if (a === null || b === null || sr === null || out === null) {
    report.sharpeDegradationNote = !last.tradeCount ? 'N/A (0 OOS Trades)' : 'N/A (0 IS Trades)';
    return report;
  }
  if (Math.abs(sr) < .1) report.sharpeDegradationNote = 'N/A (IS ≈ 0)';
  else {
    report.sharpeDegradationPct = ((out - sr) / Math.abs(sr)) * 100;
    if (!Number.isFinite(report.sharpeDegradationPct)) return missingSplit(n);
  }
  if ((sr > .4 && out < 0) || (a > 2 && b < -2)) report.overfitRisk = 'HIGH_OVERFIT';
  else if (out < 0 || (report.sharpeDegradationPct !== null && report.sharpeDegradationPct < -35)) {
    report.overfitRisk = 'MODERATE';
  } else report.overfitRisk = 'LOW';
  return report;
}

export function missingGrid(
  strategy: BacktestStrategyId, fullSampleTrialSharpes?: number[]
): ParameterSensitivitySummary {
  const reason = strategy === 'buy_and_hold'
    ? 'Buy & Hold Benchmark does not use stop-loss or position-sizing parameters.'
    : fullSampleTrialSharpes
      ? 'No held-out sample. Full-history trials only inform the Sharpe benchmark.'
      : 'No verifiable holdout grid is available.';
  return {
    strategy, notApplicable: true, notApplicableReason: reason, gridAxisLabel: reason, cells: [],
    positiveOosCount: null, medianOosReturnPct: null, medianOosSharpe: null,
    stabilityScorePct: null, fragilityStatus: 'N_A', fullSampleTrialSharpes,
  };
}

export function summarizeGrid(
  strategy: BacktestStrategyId, gridAxisLabel: string, cells: SensitivityCell[]
): ParameterSensitivitySummary {
  const active = cells.filter(c => c.tradeCount > 0);
  if (active.length !== 9) {
    return { strategy, gridAxisLabel, cells, positiveOosCount: null, medianOosReturnPct: null,
      medianOosSharpe: null, stabilityScorePct: null, fragilityStatus: 'N_A' };
  }
  const champion = active.find(c => c.isChampion);
  if (
    !champion ||
    !Number.isFinite(champion.oosNetReturnPct) ||
    active.some(c => !Number.isFinite(c.oosNetReturnPct) || !Number.isFinite(c.oosSharpeRatio))
  ) {
    return missingGrid(strategy);
  }
  const returns = active.map(c => c.oosNetReturnPct!).sort((a, b) => a - b);
  const sharpes = active.map(c => c.oosSharpeRatio!).sort((a, b) => a - b);
  const positiveOosCount = returns.filter(v => v > 0).length;
  const champ = champion.oosNetReturnPct!;
  const sameSignCount = returns.filter(v => (v >= 0) === (champ >= 0)).length;
  let fragilityStatus: ParameterSensitivitySummary['fragilityStatus'] = 'ROBUST';
  if (!positiveOosCount) fragilityStatus = 'UNPROFITABLE';
  else if ((champ > 1 && positiveOosCount <= 3) || returns[8] - returns[0] > 25) fragilityStatus = 'FRAGILE';
  else if (returns[4] < 0) fragilityStatus = 'UNPROFITABLE';
  else if (positiveOosCount <= 5 || sameSignCount < 5) fragilityStatus = 'MODERATE';
  return { strategy, gridAxisLabel, cells, positiveOosCount, medianOosReturnPct: returns[4],
    medianOosSharpe: sharpes[4], stabilityScorePct: Math.round(positiveOosCount / 9 * 100), fragilityStatus };
}
