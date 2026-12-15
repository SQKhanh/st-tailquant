import { withTtlCache } from '@/adapters/cache';
import { getUpstashConfig } from '@/adapters/cache/upstash-redis';
import { pingCoinGecko } from '@/adapters/coingecko';
import { pingJupiter } from '@/adapters/jupiter';
import { pingSolanaRpc } from '@/adapters/solana-rpc';
import { freshProbeTime, probeEvidence, type HealthServices } from '@/domain/shared/health';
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
  stale?: boolean;
  services: HealthServices;
}

function validate(report: SystemHealthReport, stale = false): SystemHealthReport {
  const now = Date.now();
  const at = Date.parse(report.timestamp);
  stale ||= report.stale === true || !freshProbeTime(at, now) || new Date(at).toISOString() !== report.timestamp;
  const { coingecko, slot, solOutUsdc, jupiterAt } = probeEvidence(stale ? undefined : report.services, at, now);
  return {
    ...report, stale, ok: report.ok === true && coingecko && slot !== null && solOutUsdc !== null,
    services: {
      coingecko: { ...report.services.coingecko, ok: coingecko },
      solanaRpc: { ok: slot !== null, slot },
      jupiter: { ok: solOutUsdc !== null, solOutUsdc, observedAtMs: jupiterAt ?? undefined },
    },
  };
}

export async function getSystemHealthReport(telemetry?: TelemetryContext): Promise<SystemHealthReport> {
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('solana-rpc');
  telemetry?.addUpstream('jupiter');

  const cachedRes = await withTtlCache(
    'health:system:v3',
    30_000,
    async () => {
      const start = Date.now();
      const [coingecko, solanaRpc, jupiter] = await Promise.all([
        pingCoinGecko().catch(() => ({ ok: false, tier: 'unknown', status: 0 })),
        pingSolanaRpc().catch(() => ({ ok: false, slot: null })),
        pingJupiter().catch(() => ({ ok: false, solOutUsdc: null })),
      ]);

      const rawSha =
        process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || 'local';
      const upstashConfigured = Boolean(getUpstashConfig());
      return validate({
        ok: coingecko.ok && solanaRpc.ok && jupiter.ok,
        version: '13.2.0',
        commitSha: rawSha.slice(0, 12),
        upstashConfigured,
        cacheBackend: upstashConfigured ? 'upstash-redis' : 'memory-lru',
        timestamp: new Date().toISOString(),
        latencyMs: Date.now() - start,
        services: { coingecko, solanaRpc, jupiter },
      });
    },
    { shouldCache: (report) => report.ok }
  );

  const report = validate(cachedRes.data, cachedRes.stale);
  telemetry?.recordCacheState({ ...cachedRes, stale: report.stale });
  return { ...report, cached: cachedRes.cached };
}
