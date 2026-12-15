import { describe, expect, it } from 'vitest';
import { runBacktest } from './backtest/engine';
import { computeRegimeAttribution } from './backtest/statistics';
import { computeRsi } from './backtest/indicators';
import { computeBasketDiagnostics } from './backtest/diagnostics';
import type { BasketPoolRun } from './backtest/types';

describe('Changing quote units cannot change the economic outcome', () => {
  it('preserves stop fills within the candle for tiny tokens including gaps through the stop', () => {
    for (const executionTiming of ['close', 'next_open'] as const) for (const gap of [1.05, .89, .65]) {
      const run = (scale: number) => runBacktest('X', 'X', [1,1,1,1,1,1.05,1.05,gap].map((price, i) => ({
        timestamp: 1690000000 + i * 86400, open: price * scale, high: price * 1.02 * scale,
        low: (i === 7 ? .65 : price * .98) * scale, close: price * scale, volume: 1000,
      })), { strategy:'ema_breakout', capitalUsd:10000, positionPct:50, stopLossPct:8,
        feeBps:25, poolReserveUsd:1e6, executionTiming });
      const reference = run(1);
      for (let exp = -24; exp <= 6; exp++) {
        const scale = 10 ** exp;
        const result = run(scale);
        const stop = result.trades[0];
        expect(stop.exitReason).toBe('stop_loss');
        expect(stop.exitPrice).toBeLessThanOrEqual(gap * scale);
        expect(stop.exitPrice / scale).toBeCloseTo(Math.min(1.05 * .92, gap), 12);
        expect(result.netPnlUsd).toBeLessThan(0);
        expect(result.netPnlUsd).toBeCloseTo(reference.netPnlUsd, 7);
      }
    }
  });
  it('preserves RSI when gains and losses are denominated in smaller units', () => {
    for (const trend of [-1, 0, 1]) {
      const prices = Array.from({length:64}, (_, i) => 100 + trend * i + Math.sin(i) * 3);
      const expected = computeRsi(prices);
      for (const scale of [1e-20, 1e-13, 1e-9, 1, 1e5]) {
        computeRsi(prices.map(p => p * scale)).forEach((rsi, i) => expect(rsi).toBeCloseTo(expected[i], 8));
      }
    }
  });
  it('classifies the same directional path independently of its price units', () => {
    const regimes = (scale: number) => computeRegimeAttribution(Array.from({length:32}, (_, i) => ({
      timestamp: 1690000000 + i * 86400, iso:'', price: (10 + i) * scale,
      netEquity: 100 + i, grossEquity: 100 + i, drawdownPct: 0,
    })));
    for (const scale of [1e-20, 1e-14, 1e-8]) expect(regimes(scale)).toEqual(regimes(1));
  });

  it('requires three marks, then reconciles all intervals from capital before the first fill', () => {
    for (const n of [0, 1, 2, 3, 12, 90]) for (const cost of [0, .125, 46.68763]) {
      const curve = Array.from({ length: n }, (_, i) => ({
        timestamp: 1690000000 + i * 86400, iso: '', drawdownPct: 0,
        price: 100 + Math.sin(i), netEquity: 10000 - cost - i, grossEquity: 10000 - i,
      }));
      const rows = computeRegimeAttribution(curve, 10000);
      expect(rows.reduce((sum, row) => sum + row.barCount, 0)).toBe(n >= 3 ? n - 1 : 0);
      expect(rows.reduce((sum, row) => sum + row.sharePct, 0)).toBeCloseTo(n >= 3 ? 100 : 0, 9);
      expect(rows.reduce((sum, row) => sum + row.netPnlUsd, 0)).toBeCloseTo(n >= 3 ? -cost - n + 1 : 0, 9);
    }
  });

  it('never lets a future price path reclassify past P&L', () => {
    for (let split = 12; split <= 74; split++) {
      const curve = Array.from({ length: split + 120 }, (_, i) => ({
        timestamp: 1690000000 + i * 86400, iso:'', drawdownPct:0,
        price: i < split ? 100 - i * (1 + Number(i % 5 === 0) * .3) : (i % 2 ? 100 : 33),
        netEquity: i >= split ? 1234 : 1200, grossEquity: 1200,
      }));
      const prefix = computeRegimeAttribution(curve.slice(0, split + 1)).map(r => r.netPnlUsd);
      expect(computeRegimeAttribution(curve).map(r => r.netPnlUsd)).toEqual(prefix);
    }
  });
  it('never compares a remaining group against itself after dropping the sole opposing pool', () => {
    for (const n of [1,2,3,12]) {
      const runs = Array.from({length:n+1}, (_, i) => ({
        poolAddress: String(i), underlyingReturnPct: i ? 10 : -90, isDistressed: !i,
        result: { barCount: 6, startTimestamp: 1, endTimestamp: 6, equityCurve: [] },
      })) as unknown as BasketPoolRun[];
      const top = computeBasketDiagnostics(runs, 100/(n+1)).topAssetOutlier;
      if (n === 1) expect(top).toBeNull();
      else expect(top?.poolAddress).not.toBe('0');
    }
  });
});
