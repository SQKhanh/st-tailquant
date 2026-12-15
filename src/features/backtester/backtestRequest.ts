import { missingGrid, missingSplit, splitAt, summarizeGrid, summarizeSplit } from '@/domain/backtest/holdout';
import type { BacktestApiResponse } from './backtestExport';

const limits = [
  { key: 'capital', label: 'Capital ($)', min: 100, max: 10_000_000 },
  { key: 'fee', label: 'Fee (bps, 0 = pool)', min: 0, max: 500 },
  { key: 'stop', label: 'Stop Loss %', min: 1, max: 50 },
] as const;

export type NumericDraft = Record<typeof limits[number]['key'], string>;

// The same gate controls rendering, requests, keyboard exports and Brief pins.
export function draftFields(draft: NumericDraft) {
  return limits.map(spec => {
    const raw = draft[spec.key];
    const n = raw.trim() ? Number(raw) : NaN;
    const valid = Number.isInteger(n) && n >= spec.min && n <= spec.max;
    const warning = valid ? null :
      spec.label + ': enter a whole number from ' + spec.min + ' to ' + spec.max.toLocaleString('en-US') + '.';
    return { ...spec, raw, warning };
  });
}

// A request ID guards against late responses; the payload must independently
// identify the run before we can display, cache, pin or export its numbers.
export function matchesRun(query: string, result: BacktestApiResponse) {
  const p = new URLSearchParams(query);
  if (result.mode !== p.get('mode')) return false;
  const settings = result.mode === 'single' ? result.singleMeta : result.basket?.cohortMeta;
  if (!settings || settings.executionTiming !== p.get('executionTiming') ||
      settings.capitalUsd !== Number(p.get('capital')) || settings.feeBps !== Number(p.get('feeBps')) ||
      settings.stopLossPct !== Number(p.get('stopLossPct')) || settings.positionPct !== 50 ||
      settings.slippageMultiplier !== Number(p.get('slippageMult'))) return false;
  if (result.mode === 'single') {
    const { requested, actual } = result.singleMeta!;
    return result.result?.strategy === p.get('strategy') &&
      result.result.poolAddress === p.get('pool') && result.pool?.address === p.get('pool') &&
      requested.timeframe === p.get('timeframe') && requested.aggregate === Number(p.get('aggregate') ?? 1) &&
      actual.timeframe === result.timeframe && actual.aggregate === result.aggregate && actual.limit === result.limit;
  }
  const b = result.basket;
  const m = b?.cohortMeta;
  return Boolean(b && m && b.strategy === p.get('strategy') &&
    m.customCandidates?.join(',') === (p.get('customPools') ?? '') &&
    m.timeframe === result.timeframe && result.aggregate === 1 && result.limit === 90 &&
    result.timeframe.startsWith('1d '));
}

// A cached response from an older deployment may have an untagged 9999.
// Preserve its P&L, but never display or export an unverifiable horizon.
export function normalizeTrackRecord(data: BacktestApiResponse): BacktestApiResponse {
  const s = data.statistics;
  if (data.mode !== 'single' || !s) return data;
  const validCadence = s.periodsPerYear !== null && Number.isFinite(s.periodsPerYear) && s.periodsPerYear > 0;
  if (s.minTrlStatus === 'finite' && validCadence && Number.isSafeInteger(s.minTrlBars) &&
      s.minTrlBars >= 2 && !s.zeroVariance && s.observedAnnualSharpe > s.expectedMaxAnnualSharpe) return data;
  if (s.minTrlBars === null && !s.isSampleSufficient && (s.minTrlStatus === 'unavailable' ||
      validCadence && (s.minTrlStatus === 'unattainable' || s.minTrlStatus === 'out-of-range'))) return data;
  return { ...data, statistics: {
    ...s, minTrlBars: null, minTrlStatus: 'unavailable', periodsPerYear: null, isSampleSufficient: false,
  } };
}

// Older cached reports can claim a moderate verdict without a split, or a
// measured zero on a window that never traded. Check both diagnostics once
// before the same result is rendered, cached or passed to either export.
export function normalizeValidation(data: BacktestApiResponse): BacktestApiResponse {
  if (data.mode !== 'single' || !data.result) return data;
  const { strategy, barCount: n } = data.result;
  if (!Number.isSafeInteger(n) || n < 0 || [data.result.equityCurve, data.ohlcvBars].some(
    list => list !== undefined && (!Array.isArray(list) || list.length !== n)
  )) return { ...data, walkForward: missingSplit(null), sensitivity: missingGrid(strategy) };
  const split = splitAt(n);
  const w = data.walkForward;
  const g = data.sensitivity;
  const valid = w?.isValid === true && split > 0 && w.splitRatioPct === 60 &&
    (w.availableBarCount === undefined || w.availableBarCount === n) &&
    w.isBarCount === split && w.oosBarCount === n - split &&
    (w.status === undefined || w.status === (w.isTradeCount && w.oosTradeCount ? 'measured' : 'no-trades'));
  const walkForward = valid ? summarizeSplit(n,
    { tradeCount: w.isTradeCount, netReturnPct: w.isNetReturnPct, sharpeRatio: w.isSharpeRatio },
    { tradeCount: w.oosTradeCount, netReturnPct: w.oosNetReturnPct, sharpeRatio: w.oosSharpeRatio })
    : missingSplit(n);

  if (strategy === 'buy_and_hold') return { ...data, walkForward, sensitivity: missingGrid(strategy) };
  let sensitivity = missingGrid(strategy);
  if (!split) {
    const trials = g?.fullSampleTrialSharpes;
    if (g?.strategy === strategy && Array.isArray(trials) && trials.length === 9 && trials.every(Number.isFinite)) {
      sensitivity = missingGrid(strategy, trials);
    }
  } else if (walkForward.isValid && g?.strategy === strategy && typeof g.gridAxisLabel === 'string' &&
      !g.notApplicable && Array.isArray(g.cells) && g.cells.length === 9 && g.cells.every(c =>
        c && typeof c.label === 'string' && c.label.trim() && typeof c.isChampion === 'boolean' &&
        Number.isSafeInteger(c.tradeCount) && c.tradeCount >= 0 && c.tradeCount <= n - split &&
        Number.isFinite(c.fullNetReturnPct) &&
        (!c.tradeCount || (Number.isFinite(c.oosNetReturnPct) && Number.isFinite(c.oosSharpeRatio)))) &&
      new Set(g.cells.map(c => c.label.trim())).size === 9 && g.cells.filter(c => c.isChampion).length === 1) {
    sensitivity = summarizeGrid(strategy, g.gridAxisLabel, g.cells.map(c => c.tradeCount ? c
      : { ...c, oosNetReturnPct: null, oosSharpeRatio: null }));
  }
  return { ...data, walkForward, sensitivity };
}
