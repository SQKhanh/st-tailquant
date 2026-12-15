import { hasComparison } from '@/domain/backtest/comparison';
import {
  getDeadSolanaCohort,
  getPoolDetails,
  getPoolOhlcv,
  getSolanaPoolsDiscovery,
} from '@/adapters/coingecko';
import { runBasketBacktest } from '@/domain/backtest/basket';
import type { BacktestStrategyId, BasketBacktestResult } from '@/domain/backtest/types';
import { isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface NormalizedBasketQuery {
  strategy: BacktestStrategyId;
  timeframe: 'day' | 'hour' | 'minute';
  aggregate: number;
  limit: number;
  capitalUsd: number;
  positionPct: number;
  feeBps: number;
  stopLossPct: number;
  slippageMultiplier: number;
  executionTiming: 'close' | 'next_open';
  customPoolsRaw: string;
}

export interface BasketBacktestResponse {
  mode: 'basket';
  timeframe: string;
  aggregate: number;
  limit: number;
  basket: BasketBacktestResult;
  customPoolsRejected: string[];
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export function resolveTimeframeSec(
  timeframe: 'day' | 'hour' | 'minute',
  aggregate: number
): number {
  const unit = timeframe === 'day' ? 86400 : timeframe === 'minute' ? 60 : 3600;
  return unit * Math.max(1, aggregate);
}

export async function runBasketCohortMode(
  q: NormalizedBasketQuery,
  telemetry?: TelemetryContext
): Promise<BasketBacktestResponse> {
  telemetry?.addUpstream('coingecko');

  const rawTokens = [...new Set(q.customPoolsRaw.split(/[\s,]+/).filter(Boolean))];
  if (rawTokens.length > 6 || rawTokens.some(addr => !isValidBase58(addr))) {
    throw new ServiceHttpError(400, 'Provide up to six valid Solana pool addresses in customPools.');
  }

  const limit = Math.min(q.limit, 180);
  const timeframe = `${q.aggregate}${q.timeframe[0]} · up to ${limit} bars`;
  const loadBars = (addr: string) => getPoolOhlcv(addr, q.timeframe, q.aggregate, limit);
  const discovery = getSolanaPoolsDiscovery().catch(() => null);
  const shortlist = discovery.then(live => live ? [
    ...live.data.bluechips.slice(0, 3), ...live.data.trending.slice(0, 4),
    ...live.data.newPools.slice(0, 2), ...live.data.microLongTail.slice(0, 3),
  ] : []);
  // An included historical pool must have a base mint in the directory
  // shortlist. Start only disjoint, unambiguous reads; keep their failures too
  // so final assembly never retries or changes the original sample order.
  const pending = new Map<string, Promise<Awaited<ReturnType<typeof loadBars>> | null>>();
  const loadOnce = (pool: SolanaPoolSummary) => {
    if (!pending.has(pool.address)) {
      pending.set(pool.address, loadBars(pool.address).catch(() => null));
    }
    return pending.get(pool.address)!;
  };
  let assembling = false;
  const overlap = (mints: ReadonlySet<string>) => {
    if (rawTokens.length) return;
    void shortlist.then(pools => {
      const seen = new Set<string>();
      const eligible = pools.filter(p => {
        if (seen.has(p.address)) return false;
        seen.add(p.address);
        return isValidBase58(p.address) && isValidBase58(p.baseMint) && !mints.has(p.baseMint) &&
          !pools.some(other => other.address === p.address && other.baseMint !== p.baseMint);
      });
      let next = 0;
      const worker = async () => {
        while (!assembling && next < eligible.length) await loadOnce(eligible[next++]);
      };
      // Up to six token histories plus six pool reads, never more than the
      // original twelve-pool fan-out. Release remaining reads at assembly.
      for (let i = 0; i < 6; i++) void worker();
    });
  };
  const [live, history, custom, pools] = await Promise.all([
    discovery,
    getDeadSolanaCohort(q.timeframe, q.aggregate, limit, overlap).catch(() => null),
    Promise.allSettled(rawTokens.map(addr => Promise.all([getPoolDetails(addr), loadBars(addr)]))),
    shortlist,
  ]);
  assembling = true;
  const sourceFailures = live ? [...(live.data.sourceFailures ?? [])] : ['pool discovery'];
  if (!history) sourceFailures.push('inactive cohort');
  else if (history.data.directoryUnavailable) sourceFailures.push('inactive directory');
  const fetchFailures = [...(history?.data.fetchFailures ?? [])];
  const skippedShortHistoryPools = [...(history?.data.skippedShortHistoryPools ?? [])];
  const deadCandidateCount = (history?.data.entries.length ?? 0) + fetchFailures.length + skippedShortHistoryPools.length;
  const customPoolsRejected: string[] = [];
  const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
  const seen = new Set<string>();
  const inputs: Array<{ cached: boolean; stale: boolean; fetchedAt: number; ageSeconds: number; expiresAt?: number }> = [];
  if (live) inputs.push(live);
  if (history) inputs.push(history);

  custom.forEach((r, i) => {
    const address = rawTokens[i];
    if (r.status === 'fulfilled' && r.value[0].data.address !== address) {
      r = { status: 'rejected', reason: 'Mismatched pool details' };
    }
    if (r.status === 'fulfilled') inputs.push(...r.value);
    // An unavailable manual lookup is a source issue, not a second pool,
    // when the historical token series already covers this pool address.
    if ((r.status === 'rejected' || r.value[1].data.length < 6) &&
        history?.data.entries.some(item => item.pool.address === address && item.bars.length >= 6)) {
      const reason = r.status === 'rejected' ? 'failed' : 'under six bars';
      sourceFailures.push(`custom pool ${address} (${reason}); using historical token candles`);
      return;
    }
    if (r.status === 'rejected') {
      fetchFailures.push(address);
    } else {
      const [detail, candles] = r.value;
      if (candles.data.length >= 6) {
        seen.add(address);
        entries.push({ pool: { ...detail.data, isCustomInjected: true }, bars: candles.data });
        return;
      }
      skippedShortHistoryPools.push(address);
    }
    customPoolsRejected.push(address);
  });

  for (const item of history?.data.entries ?? []) {
    if (seen.has(item.pool.address)) {
      // Preserve verified inactive status even for a manually entered address.
      const duplicate = entries.find(e => e.pool.address === item.pool.address);
      if (duplicate && item.pool.cohortStatus === 'DEAD_DELISTED') {
        duplicate.pool = { ...duplicate.pool, cohortStatus: 'DEAD_DELISTED' };
      }
      continue;
    }
    if (item.bars.length < 6) skippedShortHistoryPools.push(item.pool.address);
    else entries.push(item);
    seen.add(item.pool.address);
  }
  rawTokens.forEach(address => seen.add(address));
  const active = pools.filter(pool => {
    if (seen.has(pool.address)) return false;
    seen.add(pool.address);
    return true;
  });
  const candles = await Promise.all(active.map(loadOnce));
  candles.forEach((r, i) => {
    const pool = active[i];
    if (!r) fetchFailures.push(pool.address);
    else {
      inputs.push(r);
      if (r.data.length < 6) skippedShortHistoryPools.push(pool.address);
      else entries.push({ pool, bars: r.data });
    }
  });

  for (const input of inputs) telemetry?.recordCacheState(input);
  const partial = Boolean(fetchFailures.length || sourceFailures.length);
  if (!entries.length) {
    throw new ServiceHttpError(partial ? 503 : 422,
      `No usable sample. ${fetchFailures.length} fetch failures, ${sourceFailures.length} unavailable sources, ${skippedShortHistoryPools.length} histories under six bars.`);
  }
  const { strategy, capitalUsd, positionPct, feeBps, stopLossPct, slippageMultiplier, executionTiming } = q;
  const settings = { strategy, capitalUsd, positionPct, feeBps, stopLossPct, slippageMultiplier, executionTiming };
  const basket = runBasketBacktest(entries, {
    ...settings, timeframeSeconds: resolveTimeframeSec(q.timeframe, q.aggregate),
  }, { totalInactiveSolanaTracked: history?.data.directoryUnavailable ? undefined : history?.data.totalInactiveSolana });
  const now = Date.now();
  const fetchedAt = Math.min(history?.data.oldestBars ?? now, ...inputs.map(r => r.fetchedAt));
  const stale = Boolean(history?.data.stale || (history && now >= history.data.freshUntil) ||
    inputs.some(r => r.stale || now >= (r.expiresAt ?? Infinity)));
  if (stale) telemetry?.recordCacheState({ stale });
  // A secondary sensitivity check only. Do not trim the main sample or impute missing candles.
  const step = resolveTimeframeSec(q.timeframe, q.aggregate);
  const end = Math.max(...basket.runs.map(r => r.result.endTimestamp));
  const start = end - step * (limit - 1);
  const matched = basket.runs.filter(r =>
    r.result.barCount === limit && r.result.equityCurve.every((pt, i) => pt.timestamp === start + i * step)
  );
  const survivors = matched.filter(r => !r.isDistressed);
  const assetMean = (rows: typeof matched) =>
    rows.reduce((n, r) => n + r.underlyingReturnPct, 0) / rows.length;

  basket.cohortMeta = {
    matchedWindow: {
      startUtc: new Date(start * 1000).toISOString(), endUtc: new Date(end * 1000).toISOString(),
      count: matched.length, survivors: survivors.length,
      assetGapPp: survivors.length && matched.length > survivors.length
        ? assetMean(survivors) - assetMean(matched) : null,
    },
    capitalUsd, positionPct, feeBps, stopLossPct, slippageMultiplier, executionTiming,
    timeframe, sampledAt: new Date(now).toISOString(), oldestInputAt: new Date(fetchedAt).toISOString(),
    candidateCount: basket.poolCount + skippedShortHistoryPools.length + fetchFailures.length,
    activeCandidateCount: active.length, deadCandidateCount, customCandidates: rawTokens,
    customPoolsRejected, skippedShortHistoryPools, fetchFailures, sourceFailures, stale, partial,
    assetGapPp: hasComparison(basket) ? basket.assetSurvivorshipGapPct : null,
    strategyGapPp: hasComparison(basket) ? basket.survivorshipBiasGapPct : null,
    selection: 'Up to 3 blue chips, 4 trending, 2 new and 3 micro pools, 4 historical seeds, 2 inactive directory picks and 6 custom pools. Equal weight by available window. Token candles for historical picks, pool candles otherwise. Survivors classified after observation.',
  };
  return {
    mode: 'basket', timeframe, aggregate: q.aggregate, limit, basket, customPoolsRejected,
    cached: !partial && inputs.every(r => r.cached), stale, fetchedAt,
    ageSeconds: Math.max(0, Math.floor((now - fetchedAt) / 1000), ...inputs.map(r => r.ageSeconds)),
  };
}
