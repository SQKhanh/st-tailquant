import { describe, expect, it } from 'vitest';
import { missingGrid, splitAt, summarizeGrid, summarizeSplit } from './backtest/holdout';
import { runBacktest } from './backtest/engine';
import { runWalkForwardValidation, runParameterSensitivityGrid } from './backtest/validation';
import type { BacktestParams, BacktestStrategyId } from './backtest/types';

const params = (strategy: BacktestStrategyId): BacktestParams => ({
  strategy, capitalUsd: 10000, positionPct: 50, feeBps: 25, stopLossPct: 8, poolReserveUsd: 255000,
});
const bars = (n: number, prices: (i: number) => number = i => 1 + .02 * Math.sin(i)) =>
  Array.from({ length: n }, (_, i) => ({
    timestamp: 1700000000 + i * 86400, open: 1, close: prices(i), high: 1.1, low: .99, volume: 10000,
  }));

describe('Held-out measurements require a real split and a trade in the measured window', () => {
  it('counts unique clean candles, never labels whole histories as holdout', () => {
    for (const n of [0, 5, 6, 10, 24, 28, 29]) for (const strategy of ['ema_breakout', 'buy_and_hold'] as const) {
      const source = bars(n);
      const dirty = [...source, ...source, { ...bars(1)[0], timestamp: 1, close: NaN }].reverse();
      const wf = runWalkForwardValidation('a', 'test', dirty, params(strategy));
      expect(wf).toMatchObject({
        status: 'insufficient', isValid: false, availableBarCount: n, isBarCount: 0, oosBarCount: 0,
        isTradeCount: null, oosTradeCount: null, isSharpeRatio: null, oosSharpeRatio: null,
        isNetReturnPct: null, oosNetReturnPct: null, sharpeDegradationPct: null, overfitRisk: 'N_A',
      });
      expect(wf.reason).toContain(n + ' of 30');
      const grid = runParameterSensitivityGrid('a', 'test', dirty, params(strategy));
      expect(grid).toMatchObject({ notApplicable: true, cells: [], fragilityStatus: 'N_A',
        medianOosReturnPct: null, medianOosSharpe: null, stabilityScorePct: null });
      if (strategy !== 'buy_and_hold') {
        const oracle: number[] = [];
        for (const emaFast of [7,9,11]) for (const emaSlow of [17,21,25]) {
          oracle.push(runBacktest('a', 'test', source, { ...params(strategy), paramOverrides: { emaFast, emaSlow } }).sharpeRatio);
        }
        expect(grid.fullSampleTrialSharpes).toEqual(oracle);
      }
    }
  });

  it('preserves measured legs independently of the other leg, including 30 → 18/12', () => {
    for (const n of [30, 31, 32, 60, 89, 90]) for (const activeIS of [true, false]) for (const activeOOS of [true, false]) {
      const start = Math.floor(n * .6);
      const source = bars(n, i => 1 + (i < start ? Number(activeIS) * i : Number(activeOOS) * (i-start)) * .005);
      const q = params('ema_breakout');
      const first = runBacktest('a', 'test', source.slice(0, start), q);
      const last = runBacktest('a', 'test', source.slice(start), q);
      const wf = runWalkForwardValidation('a', 'test', source, q);
      expect(Boolean(first.tradeCount)).toBe(activeIS);
      expect(Boolean(last.tradeCount)).toBe(activeOOS);
      expect(wf).toMatchObject({
        isValid: true, availableBarCount: n, isBarCount: start, oosBarCount: n-start,
        isTradeCount: first.tradeCount, oosTradeCount: last.tradeCount,
        isNetReturnPct: activeIS ? first.netReturnPct : null, oosNetReturnPct: activeOOS ? last.netReturnPct : null,
        isSharpeRatio: activeIS ? first.sharpeRatio : null, oosSharpeRatio: activeOOS ? last.sharpeRatio : null,
      });
      if (!activeIS || !activeOOS) {
        expect(wf).toMatchObject({ status: 'no-trades', sharpeDegradationPct: null, overfitRisk: 'N_A' });
      } else {
        expect(wf.status).toBe('measured');
        expect(wf.sharpeDegradationPct).toBeCloseTo(100 * (last.sharpeRatio - first.sharpeRatio) / Math.abs(first.sharpeRatio), 10);
      }
    }
  });

  it('keeps an exact break-even outcome when both windows actually trade', () => {
    const series = bars(30, i => i === 17 || i === 29 ? 1.0879449618691568 : 1);
    const wf = runWalkForwardValidation('a', 'test', series, params('buy_and_hold'));
    expect(wf).toMatchObject({ status: 'measured', isValid: true, isTradeCount: 1, oosTradeCount: 1,
      isNetReturnPct: 0, oosNetReturnPct: 0 });
    expect(wf.sharpeDegradationPct).not.toBeNull();
  });
});

describe('Risk and relative Sharpe drift are distinct claims', () => {
  it('enforces strict thresholds and keeps an actual zero drift', () => {
    for (const [sr, end, a, b, risk] of [
      [1, .65, 0, 0, 'LOW'], [1, .6499, 0, 0, 'MODERATE'],
      [.4, -.01, 0, 0, 'MODERATE'], [.4001, -.01, 0, 0, 'HIGH_OVERFIT'],
      [0, .2, 2, -3, 'LOW'], [0, .2, 3, -2, 'LOW'], [0, .2, 3, -3, 'HIGH_OVERFIT'],
      [.1, .1, 0, 0, 'LOW'], [-.1, -.1, 0, 0, 'MODERATE'], [.0999, .0999, 0, 0, 'LOW'],
    ] as const) {
      const wf = summarizeSplit(30, { tradeCount: 1, netReturnPct: a, sharpeRatio: sr },
        { tradeCount: 1, netReturnPct: b, sharpeRatio: end });
      expect(wf.overfitRisk).toBe(risk);
      if (Math.abs(sr) < .1) expect(wf.sharpeDegradationPct).toBeNull();
      else expect(wf.sharpeDegradationPct).toBeCloseTo(100 * (end - sr) / Math.abs(sr), 10);
    }
  });

  it('[MEDIUM-01] guards splitAt(NaN/Infinity) and summarizes missing-champion or non-finite OOS grids safely', () => {
    for (const bad of [NaN, Infinity, -Infinity, -5, 0, 29]) {
      expect(splitAt(bad)).toBe(0);
    }
    const badWf = summarizeSplit(NaN, { tradeCount: 1, netReturnPct: 1, sharpeRatio: 1 }, { tradeCount: 1, netReturnPct: 1, sharpeRatio: 1 });
    expect(badWf).toMatchObject({ status: 'unavailable', isValid: false, availableBarCount: null, overfitRisk: 'N_A' });

    const cellsWithoutChampion = Array.from({ length: 9 }, (_, i) => ({
      label: `cell-${i}`,
      paramOverrides: { emaFast: 7, emaSlow: 17 },
      tradeCount: 2,
      fullNetReturnPct: 1,
      oosNetReturnPct: 2,
      oosSharpeRatio: 0.8,
      isChampion: false,
    }));
    expect(summarizeGrid('ema_breakout', 'Axis', cellsWithoutChampion)).toEqual(missingGrid('ema_breakout'));

    const cellsWithNonFiniteOos = cellsWithoutChampion.map((c, i) => ({
      ...c,
      isChampion: i === 4,
      oosNetReturnPct: i === 4 ? NaN : c.oosNetReturnPct,
    }));
    expect(summarizeGrid('ema_breakout', 'Axis', cellsWithNonFiniteOos)).toEqual(missingGrid('ema_breakout'));
  });
});
