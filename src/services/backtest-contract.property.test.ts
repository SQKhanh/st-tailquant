import { describe, expect, it, vi } from 'vitest';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { buildBacktestTradesCsv, buildCohortSummaryCsv } from '@/domain/export/serializers';
import { draftFields, matchesRun, normalizeTrackRecord } from '@/features/backtester/backtestRequest';
import { buildBriefCsvExport, buildBriefMarkdownSummary } from '@/features/brief/briefExport';
import { runBacktestService } from './backtest.service';
import { runBasketCohortMode } from './backtest-basket.service';

const api = vi.hoisted(() => ({
  getPoolDetails: vi.fn(), getPoolOhlcv: vi.fn(), getSolanaPoolsDiscovery: vi.fn(), getDeadSolanaCohort: vi.fn(),
}));
vi.mock('@/adapters/coingecko', () => api);
const wrap = (data: unknown, stale = false) => ({ data, stale, cached: false, fetchedAt: Date.now(), ageSeconds: 0 });
const bars = (length: number, step = 86400) => Array.from({ length }, (_, i) => ({
  timestamp: 1700000000 + i * step, open: 10, high: 12, low: 8, close: 10 + Math.sin(i), volume: 10000,
}));
const pool = (address: string, baseMint: string) => ({
  address, baseMint, name: address, dex: 'fixture', feeTierBps: 12, reserveUsd: 1e6, volume24hUsd: 5000,
});
const terms = {
  mode: 'basket', strategy: 'buy_and_hold', capital: '10000', feeBps: '0', stopLossPct: '8',
  executionTiming: 'close', slippageMult: '2',
};
const query = { strategy: 'buy_and_hold', timeframe: 'day', aggregate: 1, limit: 90, capitalUsd: 10000,
  positionPct: 50, feeBps: 0, stopLossPct: 8, slippageMultiplier: 2, executionTiming: 'close', customPoolsRaw: '' } as const;

describe('Requested, measured and exported evidence', () => {
  it('accepts only complete, in-bounds whole-number drafts', () => {
    const base = { capital: '10000', fee: '25', stop: '8' };
    for (const { key, min, max } of draftFields(base)) {
      for (const [expected, raw] of [
        [true, min], [true, max], [false, min - 1], [false, max + 1], [false, min + 0.5],
        [false, ''], [false, ' '], [false, NaN], [false, Infinity],
      ] as const) {
        const values = draftFields({ ...base, [key]: String(raw) });
        expect(values.every(f => !f.warning)).toBe(expected);
      }
    }
  });

  it('keeps eligible hourly bars if daily fails and exports only the actual cadence', async () => {
    const { address, baseMint } = PRESET_POOLS[0];
    api.getPoolDetails.mockResolvedValue(wrap(pool(address, baseMint)));
    for (const h of [1, 4]) for (const limit of [60, 360]) for (const n of [5, 6, 14, 15]) {
      for (const fallback of ['daily', 'stale', 'offline', 'shorter']) {
        api.getPoolOhlcv.mockImplementation(async (_address: string, tf: string) => {
          if (tf === 'hour') return wrap(bars(n, h * 3600));
          if (fallback === 'offline') throw new Error('offline');
          return wrap(bars(fallback === 'shorter' ? 3 : 24), fallback === 'stale');
        });
        const input = { ...terms, mode: 'single', pool: address, timeframe: 'hour', aggregate: String(h), limit: String(limit) };
        const result = runBacktestService(input);
        if (n < 6 && (fallback === 'offline' || fallback === 'shorter')) {
          await expect(result).rejects.toMatchObject({ status: fallback === 'offline' ? 503 : 404 });
          continue;
        }
        const out = await result;
        if (out.mode !== 'single') throw new Error('wrong desk');
        const day = n < 15 && ['daily', 'stale'].includes(fallback);
        const actual = day ? { timeframe: 'day', aggregate: 1, limit: Math.min(limit, 180) }
          : { timeframe: 'hour', aggregate: h, limit };
        expect(out).toMatchObject(actual);
        expect(out.singleMeta.actual).toEqual(actual);
        expect(out.singleMeta.appliedFeeBps).toBe(12);
        expect(out.stale).toBe(day && fallback === 'stale');
        expect(out.result.barCount).toBe(day ? 24 : n);
        expect(out.regimes.reduce((v, row) => v + row.barCount, 0)).toBe(out.result.barCount - 1);
        expect(out.regimes.reduce((v, row) => v + row.netPnlUsd, 0)).toBeCloseTo(out.result.netPnlUsd, 9);
        expect(out.statistics.sampleBars).toBe(out.result.barCount - 1);
        expect(out.statistics.periodsPerYear).toBe(day ? 365 : 8760 / h);
        expect(normalizeTrackRecord(out)).toBe(out);
        const old = JSON.parse(JSON.stringify(out));
        delete old.statistics.minTrlStatus;
        old.statistics.minTrlBars = 9999;
        const repaired = normalizeTrackRecord(old);
        expect(repaired.result).toEqual(out.result);
        expect(repaired.statistics).toMatchObject({
          minTrlBars: null, minTrlStatus: 'unavailable', isSampleSufficient: false,
        });
        expect(out.ohlcvBars[1].timestamp - out.ohlcvBars[0].timestamp).toBe(day ? 86400 : h * 3600);
        expect(matchesRun(new URLSearchParams(input).toString(), out)).toBe(true);
        expect(matchesRun(new URLSearchParams({ ...input, aggregate: '5' }).toString(), out)).toBe(false);
        const csv = buildBacktestTradesCsv(out.result.trades, out.singleMeta, out.stale);
        expect(csv).toContain(',' + h + 'h,' + (day ? '1d' : h + 'h') + ',' + actual.limit + ',');
      }
    }
    api.getPoolDetails.mockResolvedValueOnce(wrap(pool('foreign', baseMint)));
    await expect(runBacktestService({ pool: address })).rejects.toMatchObject({ status: 502 });
  });

  it('overlaps at most six disjoint reads, preserving priority, failures, order and every cost', async () => {
    const addresses = [...'ABCDEFGHJKLM'].map(c => c.repeat(43));
    const pools = addresses.map((a, i) => pool(a, String.fromCharCode(81 + i % 8).repeat(43)));
    const board = { bluechips: pools.slice(0, 3), trending: pools.slice(3, 7),
      newPools: pools.slice(7, 9), microLongTail: pools.slice(9) };
    for (const overlap of [0, 3, 11]) for (const failed of [1, 7, 10]) {
      let signal!: () => void;
      const wait = new Promise<void>(resolve => { signal = resolve; });
      api.getSolanaPoolsDiscovery.mockResolvedValue(wrap(board));
      api.getDeadSolanaCohort.mockImplementation(async (_t, _a, _l, notify) => {
        notify(new Set([pools[overlap].baseMint]));
        await wait;
        return wrap({ entries: [{ pool: { ...pools[overlap], cohortStatus: 'DEAD_DELISTED' }, bars: bars(90) }] });
      });
      const calls: string[] = [];
      api.getPoolOhlcv.mockImplementation(async (addr: string) => {
        calls.push(addr);
        await wait;
        if (addr === addresses[failed]) throw new Error('fixture');
        return wrap(bars(90));
      });
      const pending = runBasketCohortMode(query);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(calls).toHaveLength(6);
      expect(calls.every(a => pools[addresses.indexOf(a)].baseMint !== pools[overlap].baseMint)).toBe(true);
      signal();
      const out = await pending;
      expect(calls).toHaveLength(11);
      expect(new Set(calls)).toEqual(new Set(addresses.filter((_, i) => i !== overlap)));
      const b = out.basket;
      expect(b.runs.map(r => r.poolAddress)).toEqual([addresses[overlap], ...addresses.filter((_, i) => i !== overlap && i !== failed)]);
      expect(b.cohortMeta?.candidateCount).toBe(12);
      expect(b.cohortMeta?.fetchFailures).toEqual([addresses[failed]]);
      expect(matchesRun(new URLSearchParams(terms).toString(), out)).toBe(true);
      for (const [key, value] of Object.entries({mode:'single', strategy:'ema_breakout', capital:'11000',
        feeBps:'25', stopLossPct:'9', executionTiming:'next_open', slippageMult:'1', customPools:addresses[0]})) {
        expect(matchesRun(new URLSearchParams({ ...terms, [key]: value }).toString(), out)).toBe(false);
      }
      const csv = buildCohortSummaryCsv(b, b.strategy, out.timeframe);
      const [head, ...rows] = csv.split('\n').map(row => row.split(','));
      const sum = (key: string) => rows.reduce((n, row) => n + Number(row[head.indexOf(key)]), 0);
      expect(sum('grossPnlUsd') - sum('feeUsd') - sum('slippageUsd')).toBeCloseTo(sum('netPnlUsd'), 9);
      const view = { generatedAt: b.cohortMeta!.sampledAt, origin: 'held' as const, slot: null,
        basket:b, matrix:null, lpTop:null, lpVolPct:0, lpDailyVolPct:0, wallet:null, walletStress:[], topRwas:[] };
      const brief = buildBriefCsvExport(view);
      for (const field of ['grossPnlUsd', 'feeUsd', 'slippageUsd', 'netPnlUsd']) expect(brief).toContain(String(sum(field)));
      for (const text of [brief, buildBriefMarkdownSummary(view)]) {
        expect(text).toContain(addresses[failed]);
        expect(text).toContain('11/12');
        expect(text).toContain('2× impact');
      }
    }
  });
});
