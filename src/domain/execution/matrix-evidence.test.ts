import { describe, expect, it } from 'vitest';
import { buildExecutionDepthMatrix, type ExecutionMatrixAssetInput } from './matrix';
import { buildExitLadder } from './ladder';
import { computeRealizedHourlyVol, recommendTwapSplits, signedImpactDeltaUsd } from './pacing';

// Synthetic tier quotes and candles only. No external orders or requests.
const point = (orderUsd: number, slippageBps: number) => ({
  orderUsd, slippageBps, inputAmountUi: orderUsd, expectedOutUi: orderUsd,
  jupiterOutUi: orderUsd, effectivePrice: 1, referencePrice: 1, hiddenCostUsd: 0,
  jupiterPriceImpactPct: 0, routeLabels: [],
});
const asset: ExecutionMatrixAssetInput = {
  symbol: 'TEST', name: 'Synthetic', mint: 'test', poolAddress: 'pool', badge: '', isRwa: false,
  reserveUsd: 1e6, poolVolume24hUsd: 1e6, referencePriceUsd: 2, crossVenueBasisBps: 0,
  points: [point(100, 8), point(1000, 40)], barsHourly: [],
};

describe('Matrix evidence', () => {
  it('never values an asset against a synthetic price, even with tiers present', () => {
    const result = buildExecutionDepthMatrix([null, -1, 0, Infinity, NaN].map(referencePriceUsd =>
      ({ ...asset, referencePriceUsd })), 1000, 'buy');
    for (const row of result.rows) {
      expect(row.referencePriceUsd).toBeNull();
      expect(row.unavailableReason).toBe('Reference unavailable');
      expect(row.singleClipImpactBps).toBeNull();
      expect(row.optimalTwapImpactBps).toBeNull();
    }
    expect(result.bestSymbol).toBe('—');
  });

  it('reports quote interpolation, hours and the volatility assumption behind the drift band', () => {
    const row = buildExecutionDepthMatrix([asset], 1000, 'buy').rows[0];
    expect(row).toMatchObject({
      optimalSlices: 4, clipAtQuotedTier: false, hourlyVolSource: 'assumed',
      scheduleDurationHours: 1, hourlyVolPct: 1.2,
    });
    expect(row.almgrenDrift90Usd).toBeCloseTo(1000 * 1.64485 * 0.012 / Math.sqrt(3));
    expect(row.savingsUsd).toBeCloseTo(row.singleClipCostUsd - row.optimalTwapCostUsd);
  });

  it('keeps negative impact savings when smaller clips are more expensive', () => {
    const row = buildExecutionDepthMatrix([{ ...asset, points: [point(40, 80), point(1000, 40)] }], 1000, 'buy').rows[0];
    expect(row.clipAtQuotedTier).toBe(true);
    expect(row.savingsUsd).toBeCloseTo(-4);
  });

  it('identifies the volatility source before applying time scaling', () => {
    const bars = [1, 2, 1, 3].map((close, i) => ({ timestamp: i, close, open: 1, high: 3, low: 1, volume: 1 }));
    expect(computeRealizedHourlyVol(bars, []).hourlyVolSource).toBe('hourly');
    const daily = computeRealizedHourlyVol([], bars);
    expect(daily.hourlyVolSource).toBe('daily');
    expect(daily.hourlySigma).toBeCloseTo(daily.dailySigma / Math.sqrt(24));
    expect(computeRealizedHourlyVol([], []).hourlyVolSource).toBe('assumed');
  });
});

describe('Signed execution advantage, fixed seed 0x5441494c', () => {
  it('agrees across pacing, the selected ladder row and matrix on 256 quote surfaces', () => {
    let seed = 0x5441494c;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }
    const observed = new Set<number>();
    for (let i = 0; i < 256; i++) {
      const usd = 1000 + Math.floor(random() * 4_999_000);
      const curve = [1, 4, 10, 25].map(clips => point(usd / clips, i % 8 === 0 ? 12 : random() * 300));
      // Reverse order and omit a tier on some surfaces to exercise interpolation.
      if (i % 3 === 0) curve.splice(1, 1);
      if (i % 2 === 0) curve.reverse();
      const direction = i % 2 ? 'sell' : 'buy';
      const recommendation = recommendTwapSplits(curve, usd);
      const { rows } = buildExitLadder(curve, usd, recommendation.optimalSlices, { direction });
      const chosen = rows.find(row => row.clips === recommendation.optimalSlices)!;
      const matrix = buildExecutionDepthMatrix([{ ...asset, points: curve }], usd, direction).rows[0];
      const a = rows[0].estimatedSlippageBps!;
      const b = chosen.estimatedSlippageBps!;
      const expected = usd * (a - b) / 10_000;
      observed.add(Math.sign(expected));
      expect(matrix.optimalSlices).toBe(recommendation.optimalSlices);
      expect(signedImpactDeltaUsd(usd, a, a)).toBe(0);
      expect(signedImpactDeltaUsd(usd, b, a)).toBeCloseTo(-expected, 6);
      expect(Math.abs(expected)).toBeLessThanOrEqual(usd);
      for (const delta of [matrix.savingsUsd, chosen.savingsVsSingleClipUsd, recommendation.estimatedSavedUsd]) {
        expect(delta).toBeCloseTo(expected, 6);
      }
    }
    expect(observed).toEqual(new Set([-1, 0, 1]));
  });

  it('does not invent a comparison when the one-clip route fails or a leg is invalid', () => {
    const curve = [point(40, 8), { ...point(1000, 0), unroutable: true, slippageBps: null }];
    expect(recommendTwapSplits(curve, 1000).estimatedSavedUsd).toBeNull();
    expect(buildExitLadder(curve, 1000).rows.every(r => r.savingsVsSingleClipUsd === null)).toBe(true);
    expect(buildExecutionDepthMatrix([{ ...asset, points: curve }], 1000, 'buy').rows[0].savingsUsd).toBeNull();
    for (const bps of [null, -1, 10001, NaN, Infinity]) {
      expect(signedImpactDeltaUsd(1000, 0, bps)).toBeNull();
      expect(signedImpactDeltaUsd(1000, bps, 0)).toBeNull();
    }
    expect(signedImpactDeltaUsd(1000, 10_000, 0)).toBe(1000);
    expect(signedImpactDeltaUsd(1000, 0, 10_000)).toBe(-1000);
  });
});
