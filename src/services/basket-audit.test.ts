import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeadSolanaCohort, getPoolDetails, getPoolOhlcv, getSolanaPoolsDiscovery } from '@/adapters/coingecko';
import { runBacktestService } from './backtest.service';
import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { buildCohortSummaryCsv } from '@/domain/export/serializers';

vi.mock('@/adapters/coingecko', () => ({
  getDeadSolanaCohort: vi.fn(), getPoolDetails: vi.fn(), getPoolOhlcv: vi.fn(), getSolanaPoolsDiscovery: vi.fn(),
}));

// Synthetic fixtures. The two six-day intervals do not intersect.
const bars = (end: number, offset = 0) => Array.from({ length: 6 }, (_, i) => ({
  timestamp: 1700000000 + (offset + i) * 86400, open: 10, high: 50, low: 1, close: i === 5 ? end : 10, volume: 100,
}));
const pool = (address: string) => ({ address, name: address, reserveUsd: 1e6, feeTierBps: 25, volume24hUsd: 5000 });
const response = (data: unknown, stale = false) => ({
  data, stale, cached: false, ageSeconds: stale ? 80 : 0, fetchedAt: Date.now() - (stale ? 80000 : 0),
});
function setup(source: unknown, data: unknown) {
  vi.mocked(getSolanaPoolsDiscovery).mockResolvedValue(response({
    bluechips: source, trending: [pool('A')], newPools: [], microLongTail: [],
  }) as never);
  vi.mocked(getDeadSolanaCohort).mockResolvedValue(response({ entries: data, totalInactiveSolana: 1000 }) as never);
}
async function run(customPools = '') {
  const result = await runBacktestService({ mode: 'basket', capital: 100, strategy: 'buy_and_hold', executionTiming: 'next_open', customPools });
  if (result.mode !== 'basket') throw new Error('expected basket');
  return result;
}
describe('Basket audit with simulated CoinGecko responses', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setup([pool('A'), pool('B'), pool('C')], [{
      pool: { ...pool('D'), cohortStatus: 'DEAD_DELISTED', isInactiveSource: true }, bars: bars(2, -120),
    }]);
    vi.mocked(getPoolOhlcv).mockImplementation(async (address) => {
      if (address === 'B' || address === SOL_MINT) throw new Error('upstream');
      return response(address === 'A' ? bars(30) : bars(20).slice(1), address === 'A') as never;
    });
    vi.mocked(getPoolDetails).mockImplementation(async address => response(pool(address)) as never);
  });

  it('reconciles capital, literal next open, disjoint dates, fees, raw close ratios and export', async () => {
    const { basket: b, stale } = await run();
    expect(b.poolCount).toBe(2);
    expect(stale).toBe(true);
    expect(b.combinedEquityCurve).toHaveLength(12);
    expect(b.cohortMeta?.matchedWindow).toMatchObject({ count: 0, survivors: 0, assetGapPp: null });
    expect(b.combinedEquityCurve[0].unbiasedNetEquity).toBe(100);
    expect(b.runs[0].result.trades[0].entryPrice).toBe(10);
    expect(b.assetSurvivorshipGapPct).toBeCloseTo(200 - (200 - 80) / 2, 9);
    const final = b.combinedEquityCurve.at(-1)!;
    expect(final.unbiasedNetEquity).toBeCloseTo(100 + b.unbiasedNetReturnPct, 9);
    expect(final.unbiasedGrossEquity - final.unbiasedNetEquity).toBeCloseTo(b.totalCostDragUsd, 9);
    expect(buildCohortSummaryCsv(b, b.strategy, '1d')).toContain('startUtc');
  });

  it('deduplicates and separates failed requests from successful but short histories', async () => {
    const r = await run([SOL_MINT, USDC_MINT, SOL_MINT].join(','));
    expect(r.customPoolsRejected).toEqual([SOL_MINT, USDC_MINT]);
    expect(r.basket.cohortMeta?.skippedShortHistoryPools.sort()).toEqual(['C', USDC_MINT].sort());
    expect(r.basket.cohortMeta?.fetchFailures.sort()).toEqual(['B', SOL_MINT].sort());
    expect(r.basket.cohortMeta?.candidateCount).toBe(6);
    expect(r.basket.cohortMeta?.partial).toBe(true);
  });

  it('keeps a usable partial sample on discovery failure without inventing survivors', async () => {
    vi.mocked(getSolanaPoolsDiscovery).mockRejectedValue(new Error('upstream'));
    const { basket: b } = await run();
    expect(b.survivorCount).toBe(0);
    expect(b.cohortMeta?.sourceFailures).toContain('pool discovery');
    expect(b.cohortMeta?.assetGapPp).toBeNull();
  });

  it('computes a secondary same-calendar gap without excluding an older outlier from the main result', async () => {
    const history = Array.from({ length: 90 }, (_, i) => ({
      timestamp: 1700000000 + i * 86400, open: 10, close: 10, high: 20, low: 1, volume: 2,
    }));
    const dead = history.map((bar, i) => i === 89 ? { ...bar, close: 2 } : bar);
    setup([pool('A')], [
      { pool: { ...pool('D'), cohortStatus: 'DEAD_DELISTED' }, bars: dead },
      { pool: { ...pool('early'), cohortStatus: 'DEAD_DELISTED' }, bars: bars(1, -99) },
    ]);
    vi.mocked(getPoolOhlcv).mockResolvedValue(response(history) as never);
    const { basket: b } = await run();
    expect(b.cohortMeta?.matchedWindow).toMatchObject({ count: 2, survivors: 1, assetGapPp: 40 });
    expect(b.assetSurvivorshipGapPct).toBeCloseTo(170 / 3, 8);
    expect(b.poolCount).toBe(3);
  });

  it('rejects invalid addresses without starting upstream work', async () => {
    await expect(run('not-a-pool')).rejects.toMatchObject({ status: 400 });
    expect(getSolanaPoolsDiscovery).not.toHaveBeenCalled();
  });

  it('reports unavailable for an empty cohort instead of returning zero performance', async () => {
    setup([], []);
    vi.mocked(getPoolOhlcv).mockResolvedValue(response([]) as never);
    await expect(run()).rejects.toMatchObject({ status: 422 });
    vi.mocked(getPoolOhlcv).mockRejectedValue(new Error('internal'));
    await expect(run()).rejects.toMatchObject({ status: 503 });
  });
});
