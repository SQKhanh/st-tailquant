import { describe, expect, it } from 'vitest';
import { buildExecutionDepthMatrix, type ExecutionMatrixAssetInput } from './matrix';
import { buildExitLadder } from './ladder';
import { findExactTier, interpolateImpactBps, isClipUnroutable } from './pacing';
import type { SlippageTierPoint } from './types';

const tier = (orderUsd: number, slippageBps: number): SlippageTierPoint => ({
  orderUsd, slippageBps, inputAmountUi: orderUsd, expectedOutUi: orderUsd,
  jupiterOutUi: orderUsd, effectivePrice: 1, referencePrice: 1, hiddenCostUsd: 0,
  jupiterPriceImpactPct: 0, routeLabels: [String(orderUsd)],
});
const asset = (symbol: string, bps: number, reserveUsd: number): ExecutionMatrixAssetInput => ({
  symbol, mint: symbol, name: symbol, poolAddress: symbol, badge: '', isRwa: false,
  reserveUsd, poolVolume24hUsd: 1e6, referencePriceUsd: 2, crossVenueBasisBps: 0,
  points: [tier(1000, bps)], barsHourly: [],
});

describe('Quote identity, not approximate matching', () => {
  it('uses only the exact amount even one dollar either side of a preset, for both input orders', () => {
    for (const size of [100, 1000, 5000, 25000]) {
      for (const delta of [-1, 1]) {
        const target = size + delta;
        if (target < 100) continue;
        const pair = [tier(size, 10), tier(target, 80)];
        for (const points of [pair, pair.slice().reverse()]) {
          expect(findExactTier(points, target)?.orderUsd).toBe(target);
          expect(interpolateImpactBps(points, target)).toBe(80);
          const row = buildExitLadder(points, target).rows[0];
          expect(row.estimatedSlippageBps).toBe(80);
          expect(row.routeLabels).toEqual([String(target)]);
          const failedNeighbor = points.map(p => p.orderUsd !== target
            ? { ...p, slippageBps: null, unroutable: true } : p);
          expect(isClipUnroutable(failedNeighbor, target)).toBe(false);
          expect(isClipUnroutable(failedNeighbor, size)).toBe(true);
        }
      }
    }
  });

  it('cannot promote a modelled clip to a live quote by rounding', () => {
    for (const clips of [4, 10, 25]) {
      const usd = clips * 1000 + 1;
      const curve = [tier(1000, 12), tier(usd, 36)];
      const row = buildExitLadder(curve, usd).rows.find(r => r.clips === clips)!;
      expect(row.hasLiveJupiterQuote).toBe(false);
      expect(row.routeLabels).toEqual([]);
    }
  });

  it('ranks the true best and worst with consistent dispersion in all six input orders', () => {
    const a = asset('A', 10, 1e6), b = asset('B', 10.04, 2e6), c = asset('C', 10.08, 3e6);
    for (const permutation of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]) {
      const m = buildExecutionDepthMatrix(permutation, 1000, 'buy');
      expect([m.bestSymbol, m.worstSymbol]).toEqual(['A','C']);
      expect(m.rows.map(r => r.symbol)).toEqual(['A','B','C']);
      expect(m.dispersionBps).toBeCloseTo(0.08, 10);
    }
  });
});

describe('Historical replay: value the actual output at the initial price', () => {
  const history = (growth: number) => Array.from({ length: 10 }, (_, i) => ({
    timestamp: 1700000000 + i * 3600, open: 100, low: 50, high: 2000,
    close: 100 * growth ** i, volume: 1e6,
  }));
  function four(direction: 'buy' | 'sell', barsHourly = history(1.23), impact = 0, single = 1000) {
    const tiers = [tier(100, 0),tier(1000, impact),tier(4000, single),tier(5000,single),tier(25000,single)];
    return buildExitLadder(tiers,4000,undefined,{barsHourly,direction,poolVolume24hUsd:24e6})
      .rows.find(row => row.clips === 4)!;
  }
  it('does not treat buy-side lost output as a price markup', () => {
    const row = four('buy');
    expect(row.historicalReplaySampleCount).toBe(9);
    expect(row.historicalReplayWinRatePct).toBe(100);
    expect(row.historicalMedianAdvantageUsd).toBeCloseTo(26.0162601626,8);
  });
  it('reconciles equal notional, reciprocal prices, flat-price deltas and ties', () => {
    for (const growth of [0.8,1,1.1,1.25]) for (const impact of [0, 500, 1000, 1200]) {
      const buy = four('buy',history(growth),impact);
      const sell = four('sell',history(1/growth),impact);
      const units = (2000/100 + 2000/(100*growth)) * (1-impact/10000);
      const advantage = units * 100 - 3600;
      for (const row of [buy,sell]) {
        expect(row.historicalMedianAdvantageUsd).toBeCloseTo(advantage,8);
        expect(row.historicalReplayWinRatePct).toBe(advantage > 1e-7 ? 100 : 0);
        if (growth === 1) expect(row.historicalMedianAdvantageUsd).toBeCloseTo(row.savingsVsSingleClipUsd!,8);
      }
    }
  });
  it('skips gaps and duplicates instead of relabeling sparse data as hourly', () => {
    const bars = history(1);
    for (const rows of [bars.filter((_,i) => i !== 5), [...bars, bars[5]]]) {
      expect(four('buy', rows).historicalReplaySampleCount).toBe(7);
    }
    const sparse = four('sell',bars.map(b => ({ ...b, timestamp: b.timestamp * 2 })));
    expect([sparse.historicalReplayWinRatePct,sparse.historicalMedianAdvantageUsd]).toEqual([null,null]);
  });
});
