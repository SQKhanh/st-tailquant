import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_TOKENS, SOL_MINT } from '@/domain/shared/presets';
import { buildCorrelationMatrixData, correlationHeaders, runCorrelationService } from './correlation.service';

const api = vi.hoisted(() => ({ getPoolOhlcv: vi.fn(), getTokenOhlcv: vi.fn() }));
vi.mock('@/adapters/coingecko', () => api);
vi.mock('@/adapters/cache/upstash-redis', () => ({ getUpstashConfig: () => null }));

const sol = PRESET_TOKENS.find(t => t.mint === SOL_MINT)!.defaultPool;
const epoch = 1_800_000_000_000;
const bars = Array.from({ length: 30 }, (_, i) => ({
  timestamp: 1_795_000_000 + i * 86400, open: 100, high: 102, low: 98, close: 100 + Math.cos(i), volume: 1000,
}));
const observed = (fetchedAt = Date.now(), ttl = 60_000) => ({
  data: bars, fetchedAt, expiresAt: fetchedAt + ttl, cached: fetchedAt < Date.now(), stale: false,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(epoch);
  vi.clearAllMocks();
  api.getPoolOhlcv.mockImplementation(async () => observed());
  api.getTokenOhlcv.mockImplementation(async () => observed(Date.now(), 90_000));
});
afterEach(() => { vi.useRealTimers(); });

describe('Correlation evidence retains its shortest source lease', () => {
  it('does not promote a late or stale benchmark; stale non-benchmarks are excluded', async () => {
    for (const invalid of [
      { stale: true }, { fetchedAt: epoch + 1 }, { expiresAt: epoch }, { fetchedAt: NaN },
    ]) {
      api.getPoolOhlcv.mockImplementation(async id => id === sol ? { ...observed(), ...invalid } : observed());
      await expect(buildCorrelationMatrixData(30)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('SOL') });
      api.getPoolOhlcv.mockImplementation(async id => id === sol ? observed() : { ...observed(), ...invalid });
      const partial = await buildCorrelationMatrixData(30);
      expect(partial.matrix.symbols).toEqual(['SOL', 'TSLAx', 'GOOGLx']);
      expect(partial.skippedSymbols).toHaveLength(4);
    }
  });

  it('checks the slowest settlement before selecting a benchmark', async () => {
    api.getPoolOhlcv.mockImplementation(async () => observed(epoch - 59_999));
    api.getTokenOhlcv.mockImplementation(async () => { vi.setSystemTime(epoch + 1); return observed(); });
    await expect(buildCorrelationMatrixData(30)).rejects.toMatchObject({ status: 502 });
  });

  it('reuses valid snapshots, renews exactly at expiry and reports failed recovery as stale', async () => {
    api.getTokenOhlcv.mockImplementation(async () => observed(Date.now() - 77_400, 90_000));
    const query = () => runCorrelationService({ days: 60 });
    const first = await query();
    expect(first).toMatchObject({ fetchedAt: epoch - 77_400, freshUntil: epoch + 12_600, stale: false });
    expect(correlationHeaders(first)['Cache-Control']).toBe('public, s-maxage=12, must-revalidate');
    vi.setSystemTime(epoch + 12_599);
    const last = await query();
    expect(last).toMatchObject({ fetchedAt: first.fetchedAt, freshUntil: first.freshUntil, cached: true, stale: false });
    expect(correlationHeaders(last)['Cache-Control']).toBe('no-store');
    expect(api.getPoolOhlcv).toHaveBeenCalledTimes(5);
    vi.setSystemTime(epoch + 12_600);
    api.getPoolOhlcv.mockRejectedValue(new Error('fixture'));
    const [a, b] = await Promise.all([query(), query()]);
    for (const r of [a, b]) {
      expect(r).toMatchObject({ stale: true, fetchedAt: first.fetchedAt, ageSeconds: 90 });
      expect(correlationHeaders(r)['Cache-Control']).toBe('no-store');
    }
    expect(api.getPoolOhlcv).toHaveBeenCalledTimes(10);
    api.getPoolOhlcv.mockImplementation(async () => observed());
    expect(await query()).toMatchObject({ stale: false, freshUntil: epoch + 25_200 });
    expect(api.getPoolOhlcv).toHaveBeenCalledTimes(15);
    expect(api.getTokenOhlcv).toHaveBeenCalledTimes(6);
  });
});
