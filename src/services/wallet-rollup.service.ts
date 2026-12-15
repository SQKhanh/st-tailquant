import { buildWalletRiskReport } from '@/domain/portfolio/risk-engine';
import {
  consolidateMultiWalletRisk,
  normalizeRollupAddresses,
  type MultiWalletRollupResult,
} from '@/domain/portfolio/rollup';
import { computeWalletStressScenarios } from '@/domain/portfolio/stress';
import { ServiceHttpError, type TelemetryContext } from './telemetry';
import { runWalletAuditService } from './wallet-audit.service';

export interface WalletRollupServiceResult extends MultiWalletRollupResult {
  provenance: {
    cached: boolean;
    stale: boolean;
    fetchedAt: number;
    ageSeconds: number;
  };
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function runWalletRollupService(
  rawAddresses: string[],
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<WalletRollupServiceResult> {
  const addresses = normalizeRollupAddresses(rawAddresses, 3);
  if (addresses.length === 0) {
    throw new ServiceHttpError(400, 'Provide 1 to 3 valid Solana Base58 wallet addresses');
  }

  telemetry?.addUpstream('solana-rpc');
  telemetry?.addUpstream('coingecko');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('Wallet rollup deadline exceeded')), 15_000);
  const onParentAbort = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) onParentAbort();
    else signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const audits = await Promise.all(
      addresses.map((addr) => runWalletAuditService(addr, telemetry, ctrl.signal))
    ).catch((err) => {
      if (ctrl.signal.aborted && !signal?.aborted) {
        throw new ServiceHttpError(503, 'Incomplete wallet coverage. Combined NAV is unavailable.');
      }
      throw err;
    });
    const consolidated = consolidateMultiWalletRisk(
      audits.map(({report, coverage}, i) => {
        if (coverage.status === 'empty') return buildWalletRiskReport(addresses[i], 0, []);
        if (!report || coverage.status !== 'complete' || !('holdings' in report)) {
          throw new ServiceHttpError(503, 'Incomplete wallet coverage. Combined NAV is unavailable.');
        }
        return report;
      }),
      computeWalletStressScenarios
    );

    const anyCached = audits.every((a) => a.cached);
    const anyStale = audits.some((a) => a.stale);
    const latestFetched = audits.reduce((max, a) => Math.max(max, a.fetchedAt), Date.now());
    const maxAge = audits.reduce((max, a) => Math.max(max, a.ageSeconds), 0);

    return {
      ...consolidated,
      provenance: {
        cached: anyCached,
        stale: anyStale,
        fetchedAt: latestFetched,
        ageSeconds: maxAge,
      },
      cached: anyCached,
      stale: anyStale,
      fetchedAt: latestFetched,
      ageSeconds: maxAge,
    };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onParentAbort);
  }
}
