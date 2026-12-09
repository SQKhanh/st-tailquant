import { pingCoinGecko } from '@/adapters/coingecko';
import { pingJupiter } from '@/adapters/jupiter';
import { pingSolanaRpc } from '@/adapters/solana-rpc';
import type { TelemetryContext } from './telemetry';

export interface SystemHealthReport {
  ok: boolean;
  version: string;
  commitSha: string;
  timestamp: string;
  latencyMs: number;
  services: {
    coingecko: { ok: boolean; tier: string; status: number };
    solanaRpc: { ok: boolean; slot: number | null };
    jupiter: { ok: boolean; solOutUsdc: number | null };
  };
}

export async function getSystemHealthReport(telemetry?: TelemetryContext): Promise<SystemHealthReport> {
  const start = Date.now();
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('solana-rpc');
  telemetry?.addUpstream('jupiter');

  const [cgRes, rpcRes, jupRes] = await Promise.all([
    pingCoinGecko(),
    pingSolanaRpc(),
    pingJupiter(),
  ]);

  const rawSha =
    process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || 'local';

  return {
    ok: cgRes.ok && rpcRes.ok && jupRes.ok,
    version: '9.0.0',
    commitSha: rawSha.slice(0, 12),
    timestamp: new Date().toISOString(),
    latencyMs: Date.now() - start,
    services: {
      coingecko: cgRes,
      solanaRpc: rpcRes,
      jupiter: jupRes,
    },
  };
}
