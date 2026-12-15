import { buildPermalinkSearchString, parsePermalinkSearchParams } from '@/domain/shared/permalink';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { lpCacheHeaders } from './lp-evidence';
import { runLpService } from './lp.service';

const cg = vi.hoisted(() => ({
  getTokenPools: vi.fn(), getPoolDetails: vi.fn(), getPoolOhlcv: vi.fn(),
  getTokenTopHolders: vi.fn(), getDerivativesTickers: vi.fn(),
}));
vi.mock('@/adapters/coingecko', () => cg);
vi.mock('@/adapters/cache/upstash-redis', () => ({ getUpstashConfig: () => null }));

const pair = PRESET_TOKENS[0].defaultPool;
const other = PRESET_TOKENS[1].defaultPool;
function row(volume: number, quote = false, address = pair) {
  return { address, name: 'SOL / USDC', dex: 'orca', basePriceUsd: 100, quotePriceUsd: 1,
    baseSymbol: 'SOL', baseMint: quote ? USDC_MINT : SOL_MINT, quoteMint: quote ? SOL_MINT : USDC_MINT,
    reserveUsd: 15e6, volume24hUsd: volume, feeTierBps: 4, isAnomalyFlagged: false };
}
const bars = Array.from({ length: 72 }, (_, n) => ({
  timestamp: 1_796_212_800 + n * 3600, open: 100, high: 102, low: 98, close: 100 + Math.cos(n), volume: 5e4,
}));
let serial = 0;
const start = 1_800_000_000_000;
const input = () => ({ mint: SOL_MINT, capital: 10_000 + serial });
function observation<T>(data: T, age = 0, stale = false, ttl = 60_000) {
  const fetchedAt = Date.now() - age;
  return { data, cached: age > 0, fetchedAt, expiresAt: fetchedAt + ttl, stale, ageSeconds: Math.round(age / 1000) };
}
beforeEach(() => {
  ++serial;
  vi.useFakeTimers();
  vi.setSystemTime(start);
  vi.clearAllMocks();
  cg.getTokenPools.mockResolvedValue(observation([row(50e6)]));
  cg.getPoolDetails.mockResolvedValue(observation(row(50e6)));
  cg.getPoolOhlcv.mockResolvedValue(observation(bars));
  cg.getTokenTopHolders.mockResolvedValue(null);
  cg.getDerivativesTickers.mockResolvedValue(null);
});
afterEach(() => { vi.useRealTimers(); });

describe('LP reference identity and original observation deadlines', () => {
  it.each([false, true])('keeps the fresh listing when canonical detail is stale (quote=%s)', async quote => {
    for (const age of [0, 30_001, 65_000, 899_999]) {
      ++serial;
      const current = row(age % 2 ? 50e6 : 25e6, quote);
      cg.getTokenPools.mockResolvedValue(observation([current]));
      cg.getPoolDetails.mockResolvedValue(observation(row(5e6, quote), age, true));
      const result = await runLpService(input());
      expect(result.referencePool).toEqual(current);
      expect(result.pools).toEqual([current]);
      expect(result.stale).toBe(false);
      expect(result.fetchedAt).toBe(start);
    }
    for (const call of Object.values(cg)) expect(call).toHaveBeenCalledTimes(4);
  });

  it('retains the valid alternative and never attributes an unverified mint', async () => {
    const alternate = row(30e6, true, other);
    cg.getTokenPools.mockResolvedValue(observation([{ ...row(5e6), baseMint: other }, alternate]));
    cg.getPoolDetails.mockResolvedValue(observation(row(5e6), 65_000, true));
    expect((await runLpService(input())).pools).toEqual([alternate]);
  });

  it('applies a secondary observation deadline when its volatility changes the evaluated APR', async () => {
    cg.getTokenPools.mockResolvedValue(observation([row(50e6), row(50e6, false, other)]));
    const current = await runLpService(input());
    ++serial;
    const extreme = bars.map((x, i) => ({ ...x, close: i % 2 ? 110 : 90, high: 112, low: 88 }));
    cg.getPoolOhlcv.mockImplementation(async (address: string) => address === pair
      ? observation(bars) : observation(extreme, 65_000, true));
    const old = await runLpService(input());
    const apr = (report: typeof old) => report.evaluations.find(p => p.poolAddress === other)?.effectiveRangeFeeAprPct;
    expect(apr(old)).not.toEqual(apr(current));
    expect(old.stale).toBe(true);
    expect(old.ageSeconds).toBe(65);
  });

  it.each(['list', 'detail', 'bars'])('does not restart the %s clock on a cache hit', async source => {
    for (const age of [37_500, 59_999]) {
      ++serial;
      cg.getTokenPools.mockResolvedValue(observation([row(50e6, false, other)], source === 'list' ? age : 0));
      cg.getPoolDetails.mockResolvedValue(observation(row(50e6), source === 'detail' ? age : 0));
      cg.getPoolOhlcv.mockResolvedValue(observation(bars, source === 'bars' ? age : 0));
      const first = await runLpService(input());
      expect(first.fetchedAt).toBe(start - age);
      const reads = Object.values(cg).map(fn => fn.mock.calls.length);
      for (const dt of [-1, 0, 1]) {
        vi.setSystemTime(start + 60_000 - age + dt);
        const hit = await runLpService(input());
        expect(hit.cached).toBe(true);
        expect(hit.fetchedAt).toBe(first.fetchedAt);
        expect(hit.stale).toBe(dt >= 0);
        expect(hit.ageSeconds).toBe(Math.round((60_000 + dt) / 1000));
      }
      expect(Object.values(cg).map(fn => fn.mock.calls.length)).toEqual(reads);
      vi.setSystemTime(start);
    }
  });

  it('neither a stale listing nor a foreign detail can override valid evidence', async () => {
    cg.getTokenPools.mockResolvedValue(observation([row(5e6)], 65_000, true));
    expect((await runLpService(input())).referencePool).toEqual(row(50e6));
    ++serial;
    cg.getPoolDetails.mockResolvedValue(observation({ ...row(5e6), baseMint: other }));
    await expect(runLpService(input())).rejects.toMatchObject({ status: 404 });
    ++serial;
    cg.getTokenPools.mockResolvedValue(observation([row(25e6)]));
    const result = await runLpService(input());
    expect(result.referencePool).toEqual(row(25e6));
    expect(cg.getPoolOhlcv).toHaveBeenCalledTimes(2);
  });

  it('does not advertise a shared cache lifetime beyond the shortest remaining lease', () => {
    for (const left of [-100, 0, 1, 999, 1000, 1999, 29999, 30000, 60000]) {
      for (const stale of [false, true]) {
        const header = lpCacheHeaders({ stale, freshUntil: start + left })['Cache-Control'];
        if (stale || left < 1000) expect(header).toBe('no-store');
        else expect(header).toBe('public, s-maxage=' + Math.min(30, Math.floor(left / 1000)) + ', must-revalidate');
      }
    }
  });

  it('rechecks the directly selected pool after finalizing the estimate', async () => {
    for (const delay of [0, 1, 2]) {
      vi.setSystemTime(start);
      cg.getPoolDetails.mockResolvedValue(observation(row(50e6), 59_999));
      cg.getDerivativesTickers.mockImplementation(async () => { vi.setSystemTime(start + delay); return null; });
      const direct = await runLpService({ pool: pair });
      expect(direct.stale).toBe(delay >= 1);
      expect(direct.fetchedAt).toBe(start - 59_999);
      expect(direct.freshUntil).toBe(start + 1);
    }
  });

  it('rechecks expiry after assembly, including a provider deadline shorter than its normal TTL', async () => {
    for (const delay of [0, 1, 2]) {
      ++serial;
      vi.setSystemTime(start);
      cg.getPoolOhlcv.mockResolvedValue(observation(bars, 0, false, 1));
      cg.getDerivativesTickers.mockImplementation(async () => { vi.setSystemTime(start + delay); return null; });
      expect((await runLpService(input())).stale).toBe(delay >= 1);
    }
  });
});

describe('LP deposit contract across links and requests', () => {
  it('refuses invalid amounts before any market lookup instead of clamping or silently reopening at $10k', async () => {
    for (const raw of ['', '99', '99.9', '100.1', '10000001', '10000100', '10000000.00000000001', '0x100', 'NaN']) {
      for (const key of ['cap', 'capital']) {
        const link = parsePermalinkSearchParams('?tab=lp&' + key + '=' + raw);
        expect(link.cap).toBeUndefined();
        expect(link.invalidLpCapital).toBe(true);
      }
      await expect(runLpService({ capital: raw })).rejects.toMatchObject({ status: 400 });
    }
    for (const call of Object.values(cg)) expect(call).not.toHaveBeenCalled();
  });

  it('round-trips whole-dollar positions, including both inclusive bounds and default', async () => {
    for (const cap of [100, 101, 25100, 9999999, 10000000]) {
      const url = buildPermalinkSearchString({ tab: 'lp', cap });
      expect(parsePermalinkSearchParams(url)).toEqual({ tab: 'lp', cap });
      expect((await runLpService({ capital: cap + '.00' })).capitalUsd).toBe(cap);
    }
    expect(parsePermalinkSearchParams('?tab=lp')).toEqual({ tab: 'lp' });
    expect((await runLpService({})).capitalUsd).toBe(10_000);
    expect(parsePermalinkSearchParams('?tab=backtest&cap=100.8').cap).toBe(101);
  });
});
