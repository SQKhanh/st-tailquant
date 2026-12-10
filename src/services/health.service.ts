import { withTtlCache } from '@/adapters/cache';
import { getUpstashConfig } from '@/adapters/cache/upstash-redis';
import { pingCoinGecko } from '@/adapters/coingecko';
import { pingJupiter } from '@/adapters/jupiter';
import { pingSolanaRpc } from '@/adapters/solana-rpc';
import type { TelemetryContext } from './telemetry';

export interface SystemHealthReport {
  ok: boolean;
  version: string;
  commitSha: string;
  upstashConfigured: boolean;
  cacheBackend: 'upstash-redis' | 'memory-lru';
  timestamp: string;
  latencyMs: number;
  cached?: boolean;
  services: {
    coingecko: { ok: boolean; tier: string; status: number };
    solanaRpc: { ok: boolean; slot: number | null };
    jupiter: { ok: boolean; solOutUsdc: number | null };
  };
}

export async function getSystemHealthReport(telemetry?: TelemetryContext): Promise<SystemHealthReport> {
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('solana-rpc');
  telemetry?.addUpstream('jupiter');

  const cachedRes = await withTtlCache(
    'health:system:v2',
    30_000,
    async () => {
      const start = Date.now();
      const [cgRes, rpcRes, jupRes] = await Promise.all([
        pingCoinGecko(),
        pingSolanaRpc(),
        pingJupiter(),
      ]);

      const rawSha =
        process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || 'local';
      const upstashConfigured = Boolean(getUpstashConfig());

      return {
        ok: cgRes.ok && rpcRes.ok && jupRes.ok,
        version: '10.2.0',
        commitSha: rawSha.slice(0, 12),
        upstashConfigured,
        cacheBackend: (upstashConfigured ? 'upstash-redis' : 'memory-lru') as
          | 'upstash-redis'
          | 'memory-lru',
        timestamp: new Date().toISOString(),
        latencyMs: Date.now() - start,
        services: {
          coingecko: cgRes,
          solanaRpc: rpcRes,
          jupiter: jupRes,
        },
      };
    },
    { shouldCache: (report) => report.ok }
  );

  telemetry?.recordCacheState(cachedRes);
  return {
    ...cachedRes.data,
    cached: cachedRes.cached,
  };
}
