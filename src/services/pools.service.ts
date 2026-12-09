import {
  getPoolDetails,
  getSolanaPoolsDiscovery,
  searchSolanaPools,
} from '@/adapters/coingecko';
import { classifyPoolSearchQuery } from '@/domain/shared/security';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import type { TelemetryContext } from './telemetry';

export interface PoolsServiceResult {
  mode: 'search' | 'discovery';
  query?: string;
  warning?: string;
  pools?: SolanaPoolSummary[];
  bluechips?: SolanaPoolSummary[];
  trending?: SolanaPoolSummary[];
  newPools?: SolanaPoolSummary[];
  microLongTail?: SolanaPoolSummary[];
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function runPoolsService(
  rawQuery: string,
  telemetry?: TelemetryContext
): Promise<PoolsServiceResult> {
  const query = rawQuery.trim();

  if (query.length >= 2) {
    const classified = classifyPoolSearchQuery(query);
    if (classified.kind === 'malformed_address') {
      return {
        mode: 'search',
        query,
        warning: classified.warning,
        pools: [],
        cached: false,
        stale: false,
        fetchedAt: Date.now(),
        ageSeconds: 0,
      };
    }

    telemetry?.addUpstream('coingecko');
    if (classified.kind === 'base58_pool') {
      const detail = await getPoolDetails(classified.cleaned).catch(() => null);
      if (detail) {
        telemetry?.recordCacheState(detail);
        return {
          mode: 'search',
          query,
          pools: [detail.data],
          cached: detail.cached,
          stale: detail.stale,
          fetchedAt: detail.fetchedAt,
          ageSeconds: detail.ageSeconds,
        };
      }
    }

    const searchRes = await searchSolanaPools(classified.cleaned);
    telemetry?.recordCacheState(searchRes);
    return {
      mode: 'search',
      query,
      pools: searchRes.data,
      cached: searchRes.cached,
      stale: searchRes.stale,
      fetchedAt: searchRes.fetchedAt,
      ageSeconds: searchRes.ageSeconds,
    };
  }

  telemetry?.addUpstream('coingecko');
  const discovery = await getSolanaPoolsDiscovery();
  telemetry?.recordCacheState(discovery);
  return {
    mode: 'discovery',
    ...discovery.data,
    cached: discovery.cached,
    stale: discovery.stale,
    fetchedAt: discovery.fetchedAt,
    ageSeconds: discovery.ageSeconds,
  };
}
