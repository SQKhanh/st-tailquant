import { describe, expect, it } from 'vitest';
import { normalizeValidation } from './backtestRequest';
import { runBacktest } from '@/domain/backtest/engine';
import { runWalkForwardValidation, runParameterSensitivityGrid } from '@/domain/backtest/validation';

function fixture(n: number) {
  const settings = {
    strategy: 'ema_breakout' as const, capitalUsd: 10000, positionPct: 50,
    feeBps: 25, stopLossPct: 8, poolReserveUsd: 5000000,
  };
  const bars = Array.from({ length: n }, (_, i) => ({
    timestamp: 1700000000 + i * 86400, open: 1, high: 1.5, low: .99, close: 1 + i * .004, volume: 10000,
  }));
  return { mode: 'single' as const, timeframe: 'day', ohlcvBars: bars,
    result: runBacktest('fixture', 'test', bars, settings),
    walkForward: runWalkForwardValidation('fixture', 'test', bars, settings),
    sensitivity: runParameterSensitivityGrid('fixture', 'test', bars, settings) };
}

describe('A stale or malformed server response cannot become a held-out result', () => {
  it('retains current payloads through the UI and export boundary', () => {
    for (const count of [6, 24, 29, 30, 31, 60, 90]) {
      const data = JSON.parse(JSON.stringify(fixture(count)));
      expect(normalizeValidation(data)).toEqual(data);
    }
  });
  it('keeps P&L without old, missing or inconsistent diagnostic evidence', () => {
    for (const count of [24, 29, 30, 90]) {
      const base = fixture(count);
      for (const patch of [
        undefined, { ...base.walkForward, isValid: false, overfitRisk: 'MODERATE', oosNetReturnPct: 0 },
        { ...base.walkForward, oosBarCount: 0 }, { ...base.walkForward, oosTradeCount: -1 },
        { ...base.walkForward, isSharpeRatio: null }, { ...base.walkForward, isTradeCount: .5 },
      ] as const) {
        const out = normalizeValidation({ ...base, walkForward: patch });
        expect(out.result).toBe(base.result);
        expect(out.walkForward).toMatchObject({ status: count < 30 ? 'insufficient' : 'unavailable',
          isValid: false, overfitRisk: 'N_A', oosNetReturnPct: null, sharpeDegradationPct: null });
        expect(out.sensitivity?.cells).toHaveLength(0);
      }
    }
  });
  it('rejects contradictory samples, duplicate grid rows and invalid champion indicators', () => {
    const base = fixture(30);
    const { sensitivity: g } = base;
    const first = g.cells[0];
    for (const cells of [[first, ...g.cells.slice(0, 8)], [{ ...first, isChampion: 1 }, ...g.cells.slice(1)]]) {
      const out = normalizeValidation(JSON.parse(JSON.stringify({ ...base, sensitivity: { ...g, cells } })));
      expect(out.sensitivity?.cells).toHaveLength(0);
    }
    for (const n of [0, 24, 29]) {
      expect(normalizeValidation({ ...base, ohlcvBars: base.ohlcvBars.slice(0,n) }).walkForward?.status).toBe('unavailable');
      expect(normalizeValidation({ ...base, result: { ...base.result,
        equityCurve: base.result.equityCurve.slice(0,n) } }).walkForward?.status).toBe('unavailable');
    }
  });
});
