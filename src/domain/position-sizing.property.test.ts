import { describe, expect, it } from 'vitest';
import { feeOnlyBreakEvenPct } from './backtest/friction';
import { runBacktest } from './backtest/engine';
const bars = Array.from({length: 7}, (_, i) => ({
  timestamp: 1700000000 + 3600*i, open:100+i, low:100+i, high:100+i, close:100+i, volume:10000,
}));
describe('Unleveraged EMA sizing', () => {
  for (const poolReserveUsd of [100, 1000000]) {
    it('honors the requested position and 10% pool reserve for ' + poolReserveUsd, () => {
      for (const positionPct of [1, 2, 3, 4, 5, 50, 100]) {
        const t = runBacktest('test','test',bars, {strategy:'ema_breakout',positionPct,capitalUsd:10000,poolReserveUsd,
          feeBps:25,stopLossPct:8}).trades[0];
        expect(t.sizeUsd).toBeLessThanOrEqual(Math.min(10000*positionPct/100,poolReserveUsd*0.10) + 1e-7);
      }
    });
  }
});

it('balances both sides of a round trip for every fixed desk fee, without assuming a zero pool fee', () => {
  for (const unknown of [0,-1,0.1,501,NaN,Infinity]) expect(feeOnlyBreakEvenPct(unknown)).toBeNull();
  expect(feeOnlyBreakEvenPct(25)?.toFixed(4)).toBe('0.5013');
  for (let bps = 1; bps <= 500; bps++) {
    const entry = 10000;
    const exit = entry * (1 + feeOnlyBreakEvenPct(bps)! / 100);
    const fees = (entry + exit) * bps / 10000;
    expect(exit - entry - fees).toBeCloseTo(0,7);
  }
});
