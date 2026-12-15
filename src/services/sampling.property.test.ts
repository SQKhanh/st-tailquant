import { describe, expect, it, vi } from 'vitest';
import { getDeadSolanaCohort, getPoolOhlcv, getSolanaPoolsDiscovery } from '@/adapters/coingecko';
import { runBasketCohortMode } from './backtest-basket.service';
import { briefBasket, readDeskSnapshot, rememberDesk, updateCurrentBasket } from '@/features/shared/briefSnapshot';
import { buildBriefCsvExport, buildBriefMarkdownSummary } from '@/features/brief/briefExport';
import { buildCohortSummaryCsv } from '@/domain/export/serializers';
vi.mock('@/adapters/coingecko', () => ({
  getDeadSolanaCohort: vi.fn(), getPoolOhlcv: vi.fn(), getSolanaPoolsDiscovery: vi.fn(),
}));

const pool = (address: string) => ({ address, name: address, reserveUsd: 1e6, feeTierBps: 25, volume24hUsd: 5000 });
const now = 1700000000000;
const wrap = (data: unknown, stale = false) => ({
  data, stale, cached: true, ageSeconds: stale ? 180 : 0, fetchedAt: now - (stale ? 180000 : 0),
});
const bars = Array.from({ length: 6 }, (_, i) => ({
  timestamp: 1690000000 + i * 86400, open: 10, high: 12, low: 9, close: 10 + i / 10, volume: 100,
}));
const source = ['A', 'B', 'C'];

describe('Partition and handoff: mocked CoinGecko', () => {
  it('checks every ready/short/failed/stale triple and preserves sampled provenance across desk handoffs', async () => {
    const pools = source.map(pool);
    vi.mocked(getSolanaPoolsDiscovery).mockResolvedValue(wrap({
      bluechips: pools, trending: [...pools].reverse(), newPools: [], microLongTail: [],
    }) as never);
    vi.mocked(getDeadSolanaCohort).mockResolvedValue(wrap({entries: [], totalInactiveSolana: 15}) as never);
    let prior = '';
    for (let code = 0; code < 64; ++code) {
      const outcome = (addr: string) => (code >> (2 * source.indexOf(addr))) & 3;
      const ready = source.filter(x => outcome(x) < 2);
      const short = source.filter(x => outcome(x) === 2);
      const failed = source.filter(x => outcome(x) === 3);
      const stale = source.some(x => outcome(x) === 1);
      vi.mocked(getPoolOhlcv).mockImplementation(async addr => {
        if (outcome(addr) === 3) throw new Error('synthetic outage');
        return wrap(outcome(addr) === 2 ? bars.slice(0, 5) : bars, outcome(addr) === 1) as never;
      });
      const request = runBasketCohortMode({strategy:'buy_and_hold', timeframe:'day', aggregate:1, limit:6, capitalUsd:100 + code,
        positionPct:50, feeBps:10, stopLossPct:8, slippageMultiplier:1, executionTiming:'next_open', customPoolsRaw:''});
      if (ready.length === 0) {
        await expect(request).rejects.toMatchObject({status: failed.length ? 503 : 422});
        continue;
      }
      const result = await request;
      const {basket: b} = result;
      const meta = b.cohortMeta!;
      expect(b.runs.map(r => r.poolAddress)).toEqual(ready);
      expect(meta.fetchFailures).toEqual(failed);
      expect(meta.skippedShortHistoryPools).toEqual(short);
      expect(meta.candidateCount).toBe(source.length);
      expect(meta.stale).toBe(stale);
      expect(result.fetchedAt).toBe(now - (stale ? 180000 : 0));
      expect(Boolean(meta.partial)).toBe(failed.length > 0);
      expect(meta.matchedWindow.count).toBe(ready.length);
      expect(meta.matchedWindow.assetGapPp).toBeNull();
      expect([meta.strategyGapPp, meta.assetGapPp]).toEqual([null, null]);
      const csv = buildCohortSummaryCsv(b, b.strategy, 'day');
      expect(csv.trim().split('\n')).toHaveLength(ready.length + 1);
      expect(csv).toContain(meta.sampledAt);
      const view = {
        basket:b, origin:'held' as const, generatedAt:meta.sampledAt, slot:null,
        lpTop:null, lpVolPct:0, lpDailyVolPct:0, wallet:null, walletStress:[], topRwas:[], matrix:null,
      };
      for (const exportText of [buildBriefCsvExport(view), buildBriefMarkdownSummary(view)]) {
        expect(exportText).toContain(meta.sampledAt);
        expect(exportText).toContain('CoinGecko API & GeckoTerminal');
        expect(exportText).toContain('Historical backtest: modeled, not actual trades');
        expect(exportText).toContain('Jupiter quotes not included');
        expect(exportText).toContain(meta.matchedWindow.startUtc.slice(0,10));
        expect(exportText).toContain('N/A (all survived)');
        expect(exportText).not.toContain('0.00 pp');
        expect(exportText).toContain(ready.length + '/' + source.length);
        expect(exportText).toContain('stale=' + stale);
      }
      updateCurrentBasket(b);
      const url = rememberDesk('backtester', '?tab=backtester');
      const query = url.slice(url.indexOf('?'));
      updateCurrentBasket();
      expect(briefBasket(readDeskSnapshot(query))).toBe(b);
      if (prior) expect(briefBasket(readDeskSnapshot(prior), b)).toBeNull();
      prior = query;
    }
  });
});
