import { describe, expect, it } from 'vitest';
import { minimumTrackRecord } from './backtest/track-record';
import { computeStrategyStatistics } from './backtest/statistics';

function study(annual: number, step = 86400, trials = 1, flat = false, tradeCount = 2) {
  let equity = 10000;
  const bars = Array.from({ length: 61 }, (_, i) => ({
    timestamp: 1700000000 + step * i,
    open: 10, close: 10, high: 10, low: 10, volume: 100,
  }));
  const equityCurve = bars.map(({ timestamp }, i) => {
    if (i && !flat) equity *= i % 2 === 1 ? 1.01 : .99;
    return { timestamp, iso: '', netEquity: equity, grossEquity: equity, price: 10, drawdownPct: 0 };
  });
  return computeStrategyStatistics({
    bars, equityCurve, observedAnnualSharpe: annual, trialAnnualSharpes: [0, .2, -.2],
    trialsCount: trials, historicalVar95Pct: 1, historicalCvar99Pct: 1, tradeCount,
  });
}

const z = 1.6448536269514722;
const steps = [900, 3600, 14400, 86400];

describe('The 95% track record is a minimum count of observed return intervals', () => {
  it('does not equate more history with a better Sharpe', () => {
    for (const step of steps) for (const trials of [1, 6, 15]) {
      const benchmark = study(0, step, trials).expectedMaxAnnualSharpe;
      for (const annual of [-1, 0, benchmark]) {
        const r = study(annual, step, trials);
        expect(r).toMatchObject({ minTrlBars: null, minTrlStatus: 'unattainable', isSampleSufficient: false });
        expect(JSON.parse(JSON.stringify(r)).minTrlBars).toBeNull();
      }
      const tiny = benchmark + Math.max(1, benchmark) * Number.EPSILON;
      expect(study(tiny, step, trials)).toMatchObject({
        minTrlBars: null, minTrlStatus: 'out-of-range', isSampleSufficient: false,
      });
    }
  });

  it('inverts the test using actual time deltas and no optimistic minimum excess', () => {
    for (const step of steps) for (const trials of [1, 6, 15]) {
      const perYear = 365 * 86400 / step;
      const benchmark = study(0, step, trials).expectedMaxAnnualSharpe;
      let previous = Infinity;
      for (const gap of [.0001, .001, .01, .1, 1, 3]) {
        const r = study(benchmark + gap, step, trials);
        expect(r.periodsPerYear).toBe(perYear);
        expect(r.sampleBars).toBe(60);
        const s = r.observedAnnualSharpe / Math.sqrt(perYear);
        const excess = (r.observedAnnualSharpe - r.expectedMaxAnnualSharpe) / Math.sqrt(perYear);
        const factor = 1 - r.skewness * s + (r.excessKurtosis + 2) / 4 * s * s;
        const required = (z / excess) ** 2 * factor;
        const n = r.minTrlBars!;
        expect(r.minTrlStatus).toBe('finite');
        expect(Number.isSafeInteger(n)).toBe(true);
        expect(n - 1).toBeGreaterThanOrEqual(required - Math.max(1, required) * 2e-15);
        expect(n - 2).toBeLessThan(required + Math.max(1, required) * 2e-15);
        expect(n).toBeLessThan(previous);
        previous = n;
        expect(r.isSampleSufficient).toBe(60 >= n && 60 >= r.minBtlBars);
      }
    }
  });

  it('requires variance, trade evidence, cadence and finite inputs', () => {
    for (const r of [
      study(1, 86400, 1, true, 2), study(1, 86400, 1, false, 0),
      study(1, 0), study(NaN), study(Infinity),
    ]) {
      expect(r).toMatchObject({ minTrlBars: null, minTrlStatus: 'unavailable', isSampleSufficient: false });
    }
  });
});

describe('Integer boundaries use the represented inputs, not a rounded horizon', () => {
  it('preserves exact counts, even a real 9,999, and rounds each adjacent horizon up', () => {
    // Equal observed and critical scores cancel exactly, so T = 1 + ceil(P).
    for (const n of [1, 2, 365, 2190, 9998, 100_000_000, Number.MAX_SAFE_INTEGER - 1]) {
      expect(minimumTrackRecord(z, 0, n, 1)).toEqual({ minTrlStatus: 'finite', minTrlBars: n + 1 });
    }
    for (let exp = 0; exp <= 51; exp++) {
      const n = 2 ** exp;
      const ulp = Number.EPSILON * n;
      expect(minimumTrackRecord(z, 0, n - ulp, 1).minTrlBars).toBe(n + 1);
      expect(minimumTrackRecord(z, 0, n + ulp, 1).minTrlBars).toBe(n + 2);
    }
    expect(minimumTrackRecord(z, 0, Number.MAX_SAFE_INTEGER, 1)).toEqual({
      minTrlStatus: 'out-of-range', minTrlBars: null,
    });
    expect(minimumTrackRecord(Number.MIN_VALUE, 0, 1, 1).minTrlStatus).toBe('out-of-range');
    expect(minimumTrackRecord(Number.MAX_VALUE, 0, Number.MIN_VALUE, 1).minTrlBars).toBe(2);
  });

  it('never reports an unsafe count or accepts an invalid period/factor', () => {
    for (const value of [NaN, Infinity, -Infinity, 0, -1]) {
      expect(minimumTrackRecord(1, 0, value, 1).minTrlStatus).toBe('unavailable');
      expect(minimumTrackRecord(1, 0, 1, value).minTrlStatus).toBe('unavailable');
    }
  });
});
