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

export function formatBasketTimeframeLabel(tf: 'day' | 'hour' | 'minute'): string {
  if (tf === 'day') return '1d (90d)';
  if (tf === 'hour') return '1h (7d)';
  return '15m';
}

export async function runBasketCohortMode(
  q: NormalizedBasketQuery,
  telemetry?: TelemetryContext
): Promise<BasketBacktestResponse> {
  telemetry?.addUpstream('coingecko');

  const rawTokens = q.customPoolsRaw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const invalidSyntax = rawTokens.filter((addr) => !isValidBase58(addr));
  if (invalidSyntax.length > 0) {
    throw new ServiceHttpError(
      400,
      `Invalid Solana pool address in customPools: ${invalidSyntax[0]}`
    );
  }

  const customPoolsRejected: string[] = [];
  const [discoveryRes, deadCohortRes, customResults] = await Promise.all([
    getSolanaPoolsDiscovery(),
    getDeadSolanaCohort(q.timeframe, q.aggregate, Math.min(q.limit, 180)),
    Promise.allSettled(
      rawTokens.map(async (addr) => {
        const [detailRes, ohlcvRes] = await Promise.all([
          getPoolDetails(addr),
          getPoolOhlcv(addr, q.timeframe, q.aggregate, Math.min(q.limit, 180)),
        ]);
        return {
          pool: { ...detailRes.data, isCustomInjected: true } satisfies SolanaPoolSummary,
          bars: ohlcvRes.data,
        };
      })
    ),
  ]);

  telemetry?.recordCacheState(discoveryRes);
  telemetry?.recordCacheState(deadCohortRes);

  const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
  const seenAddresses = new Set<string>();

  rawTokens.forEach((addr, idx) => {
    const r = customResults[idx];
    if (r?.status === 'fulfilled' && r.value.bars.length >= 6) {
      seenAddresses.add(r.value.pool.address);
      entries.push(r.value);
    } else {
      customPoolsRejected.push(addr);
    }
  });

  for (const deadItem of deadCohortRes.data.entries) {
    if (!seenAddresses.has(deadItem.pool.address) && deadItem.bars.length >= 6) {
      seenAddresses.add(deadItem.pool.address);
      entries.push(deadItem);
    }
  }

  const activeCandidates: SolanaPoolSummary[] = [
    ...discoveryRes.data.bluechips.slice(0, 3),
    ...discoveryRes.data.trending.slice(0, 4),
    ...discoveryRes.data.newPools.slice(0, 2),
    ...discoveryRes.data.microLongTail.slice(0, 3),
  ];

  const uniqueActive: SolanaPoolSummary[] = [];
  for (const cand of activeCandidates) {
    if (!seenAddresses.has(cand.address)) {
      seenAddresses.add(cand.address);
      uniqueActive.push(cand);
    }
  }

  const activeBarsSettled = await Promise.allSettled(
    uniqueActive.map((p) => getPoolOhlcv(p.address, q.timeframe, q.aggregate, Math.min(q.limit, 180)))
  );

  const skippedShortHistoryPools: string[] = [];
  uniqueActive.forEach((pool, idx) => {
    const r = activeBarsSettled[idx];
    if (r?.status === 'fulfilled' && r.value.data.length >= 6) {
      entries.push({ pool, bars: r.value.data });
    } else {
      skippedShortHistoryPools.push(pool.name);
    }
  });

  const basket = runBasketBacktest(
    entries,
    {
      strategy: q.strategy,
      capitalUsd: q.capitalUsd,
      positionPct: q.positionPct,
      feeBps: q.feeBps,
      stopLossPct: q.stopLossPct,
      timeframeSeconds: resolveTimeframeSec(q.timeframe, q.aggregate),
      maxTimelineDays: q.timeframe === 'day' ? 90 : undefined,
      slippageMultiplier: q.slippageMultiplier,
      executionTiming: q.executionTiming,
    },
    { totalInactiveSolanaTracked: deadCohortRes.data.totalInactiveSolana }
  );
  basket.cohortMeta = {
    activeCandidateCount: uniqueActive.length,
    deadCandidateCount: deadCohortRes.data.entries.length,
    skippedShortHistoryPools,
  };

  return {
    mode: 'basket',
    timeframe: formatBasketTimeframeLabel(q.timeframe),
    aggregate: q.aggregate,
    limit: q.limit,
    basket,
    customPoolsRejected,
    cached: discoveryRes.cached && deadCohortRes.cached,
    stale: discoveryRes.stale || deadCohortRes.stale,
    fetchedAt: Math.min(discoveryRes.fetchedAt, deadCohortRes.fetchedAt),
    ageSeconds: Math.max(discoveryRes.ageSeconds, deadCohortRes.ageSeconds),
  };
}
