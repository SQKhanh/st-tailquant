import { describe, expect, it } from 'vitest';
import { runBasketBacktest } from './backtest/basket';
import {
  buildExecutiveBriefCsv,
  buildExecutiveBriefMarkdown,
} from './export/serializers';
import { fmtPp } from './shared/format';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';

function makeCandles(
  closes: number[],
  startSec = 1_789_000_000,
  stepSec = 86_400
): OhlcvBar[] {
  return closes.map((c, idx) => ({
    timestamp: startSec + idx * stepSec,
    open: c,
    high: c * 1.02,
    low: c * 0.98,
    close: c,
    volume: 100_000,
  }));
}

function makePool(
  overrides: Partial<SolanaPoolSummary> & { address: string; name: string }
): SolanaPoolSummary {
  return {
    dex: 'raydium',
    baseSymbol: overrides.name.split('/')[0].trim(),
    quoteSymbol: 'SOL',
    baseMint: `Mint${overrides.address}`,
    quoteMint: 'So11111111111111111111111111111111111111112',
        basePriceUsd: 1,
    quotePriceUsd: 1,
    reserveUsd: 500_000,
    volume24hUsd: 250_000,
    volume1hUsd: 10_000,
    priceChange24hPct: 0,
    priceChange1hPct: 0,
    buys24h: 100,
    sells24h: 100,
    poolCreatedAt: null,
    feeTierBps: 25,
    isAnomalyFlagged: false,
    category: 'bluechip',
    cohortStatus: 'SURVIVOR',
    ...overrides,
  };
}

const BASE_PARAMS = {
  strategy: 'buy_and_hold' as const,
  capitalUsd: 10_000,
  positionPct: 100,
  feeBps: 25,
  stopLossPct: 100,
  poolReserveUsd: 500_000,
  timeframeSeconds: 86_400,
};

describe('Asset B&H Gap Diagnostics, Units (pp) & Edge Cases', () => {
  it('formats percentage-point deltas cleanly without signed zero', () => {
    expect(fmtPp(72.0443)).toBe('+72.04 pp');
    expect(fmtPp(-1.256)).toBe('-1.26 pp');
    expect(fmtPp(-0.001)).toBe('0.00 pp');
    expect(fmtPp(Number.NaN)).toBe('0.00 pp');
  });

  it('matches hand-calculated unweighted arithmetic mean and attributes single-pool right-tail outlier without clipping', () => {
    // 2 survivors: Pool A = -20% (100 -> 80), Pool B = +500% (0.0005 -> 0.0030, tiny start price)
    // 2 dead pools: Pool C = -80% (10 -> 2), Pool D = -90% (10 -> 1)
    // Hand math:
    //   Survivor Asset Mean = (-20 + 500) / 2 = +240.00%
    //   All-Cohort Asset Mean = (-20 + 500 - 80 - 90) / 4 = +77.50%
    //   Asset B&H Gap = 240.00 - 77.50 = +162.50 pp
    //   Leave-one-out removing Pool B:
    //     Remaining survivor mean = -20.00%, remaining cohort mean = (-20 - 80 - 90)/3 = -63.3333%
    //     Gap without Pool B = -20 - (-63.3333) = +43.3333 pp
    //     Pool B impact on gap = 162.50 - 43.3333 = +119.1667 pp
    const start = 1_789_000_000;
    const basket = runBasketBacktest(
      [
        {
          pool: makePool({ address: 'A', name: 'SOL / USDC', cohortStatus: 'SURVIVOR' }),
          bars: makeCandles([100, 95, 90, 88, 85, 82, 80], start),
        },
        {
          pool: makePool({ address: 'B', name: 'OUTLIER / SOL', cohortStatus: 'SURVIVOR', category: 'trending' }),
          bars: makeCandles([0.0005, 0.0008, 0.0012, 0.0018, 0.0022, 0.0027, 0.003], start),
        },
        {
          pool: makePool({ address: 'C', name: 'DEAD1 / SOL', cohortStatus: 'DEAD_DELISTED', isInactiveSource: true, reserveUsd: 5_000 }),
          bars: makeCandles([10, 8, 6, 4, 3, 2.5, 2], start),
        },
        {
          pool: makePool({ address: 'D', name: 'DEAD2 / SOL', cohortStatus: 'DEAD_DELISTED', isInactiveSource: true, reserveUsd: 3_000 }),
          bars: makeCandles([10, 7, 5, 3, 2, 1.5, 1], start),
        },
      ],
      BASE_PARAMS
    );

    expect(basket.survivorAssetReturnPct).toBeCloseTo(240, 6);
    expect(basket.unbiasedAssetReturnPct).toBeCloseTo(77.5, 6);
    expect(basket.assetSurvivorshipGapPct).toBeCloseTo(162.5, 6);
    expect(basket.diagnostics?.hasSurvivors).toBe(true);
    expect(basket.diagnostics?.assetGapUnit).toBe('pp');
    expect(basket.diagnostics?.topAssetOutlier?.poolName).toBe('OUTLIER / SOL');
    expect(basket.diagnostics?.topAssetOutlier?.gapWithoutOutlierPp).toBeCloseTo(43.333333, 4);
    expect(basket.diagnostics?.topAssetOutlier?.impactOnGapPp).toBeCloseTo(119.166667, 4);
    expect(basket.diagnostics?.windowAlignment.tinyStartPricePoolCount).toBe(1);

    const md = buildExecutiveBriefMarkdown({
      generatedAtIso: '2026-12-12T00:00:00.000Z',
      basket,
    });
    expect(md).toContain('Asset B&H Gap:** +162.50 pp');
    expect(md).toContain('Outlier Attribution (Unweighted Mean Preserved)');
    expect(md).toContain('OUTLIER / SOL');

    const csv = buildExecutiveBriefCsv({
      generatedAtIso: '2026-12-12T00:00:00.000Z',
      basket,
    });
    expect(csv).toContain('proof1_cohort,assetSurvivorshipGapPp,162.50');
  });

  it('flags misaligned historical windows and short-history dead pools without dropping them', () => {
    const liveStart = 1_789_000_000;
    const oldStart = liveStart - 120 * 86_400; // ended ~111 days before live bars
    const liveSeries = Array.from({ length: 40 }, (_, i) => 100 + i * 0.5);
    const deadShortSeries = [10, 12, 15, 14, 16, 15, 16.25, 16.25, 16.25, 16.25]; // 10 bars

    const basket = runBasketBacktest(
      [
        {
          pool: makePool({ address: 'L1', name: 'LIVE1 / USDC', cohortStatus: 'SURVIVOR' }),
          bars: makeCandles(liveSeries, liveStart),
        },
        {
          pool: makePool({ address: 'L2', name: 'LIVE2 / USDC', cohortStatus: 'SURVIVOR' }),
          bars: makeCandles(liveSeries, liveStart),
        },
        {
          pool: makePool({ address: 'H1', name: 'HALTED / SOL', cohortStatus: 'DEAD_DELISTED', isInactiveSource: true, reserveUsd: 8_000 }),
          bars: makeCandles(deadShortSeries, oldStart),
        },
      ],
      BASE_PARAMS
    );

    expect(basket.poolCount).toBe(3);
    expect(basket.diagnostics?.windowAlignment.misalignedPoolCount).toBe(1);
    expect(basket.diagnostics?.windowAlignment.shortHistoryPoolCount).toBe(1);
  });

  it('handles 0-survivor cohorts transparently as N/A in diagnostics and exports', () => {
    const start = 1_789_000_000;
    const basket = runBasketBacktest(
      [
        {
          pool: makePool({ address: 'D1', name: 'RUG1 / SOL', cohortStatus: 'DEAD_DELISTED', isInactiveSource: true, reserveUsd: 2_000 }),
          bars: makeCandles([10, 8, 6, 4, 2, 1, 0.5], start),
        },
        {
          pool: makePool({ address: 'D2', name: 'RUG2 / SOL', cohortStatus: 'DRAWDOWN_COLLAPSED', reserveUsd: 4_000 }),
          bars: makeCandles([10, 7, 5, 3, 2, 1.5, 1], start),
        },
      ],
      BASE_PARAMS
    );

    expect(basket.survivorCount).toBe(0);
    expect(basket.diagnostics?.hasSurvivors).toBe(false);
    expect(basket.diagnostics?.topAssetOutlier).toBeNull();
    expect(basket.assetSurvivorshipGapPct).toBeNull();
    expect(basket.survivorshipBiasGapPct).toBeNull();
    expect(basket.survivorOnlyNetReturnPct).toBeNull();
    expect(basket.combinedEquityCurve.every(p => p.survivorEquity === null)).toBe(true);

    const md = buildExecutiveBriefMarkdown({
      generatedAtIso: '2026-12-12T00:00:00.000Z',
      basket,
    });
    expect(md).toContain('N/A (0 survivors)');

    const csv = buildExecutiveBriefCsv({
      generatedAtIso: '2026-12-12T00:00:00.000Z',
      basket,
    });
    expect(csv).toContain('proof1_cohort,assetSurvivorshipGapPp,N/A');
  });
});
