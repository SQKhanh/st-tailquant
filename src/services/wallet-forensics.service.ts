import { withTtlCache } from '@/adapters/cache';
import { getPoolOhlcv, getPoolsMulti, getWalletSolanaTrades } from '@/adapters/coingecko';
import {
  auditWalletExecutionForensics,
  type ForensicPoolMeta,
  type WalletExecutionForensicsReport,
} from '@/domain/execution/forensics';
import { isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface WalletForensicsResult {
  report: WalletExecutionForensicsReport;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

function combineAbortSignals(external: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const t = AbortSignal.timeout(timeoutMs);
  if (!external) return t;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, t]);
  return t;
}

async function raceAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  fallback: () => T
): Promise<T> {
  if (signal.aborted) return fallback();
  return new Promise<T>((resolve) => {
    const onAbort = () => resolve(fallback());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve(fallback());
      }
    );
  });
}

export async function runWalletForensicsService(
  addressRaw: string,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<WalletForensicsResult> {
  const address = addressRaw.trim();
  if (!isValidBase58(address)) {
    throw new ServiceHttpError(400, 'Invalid Solana wallet address (must be 32-byte Base58)');
  }

  telemetry?.addUpstream('coingecko');
  const cachedRes = await withTtlCache(`wallet:forensics:v1:${address}`, 45_000, async () => {
    const fanSignal = combineAbortSignals(signal, 8_800);
    const tradesRes = await raceAbort(
      getWalletSolanaTrades(address, fanSignal),
      fanSignal,
      () => ({ data: [], cached: false, stale: false, fetchedAt: Date.now(), ageSeconds: 0 })
    );

    const swaps = tradesRes.data;
    if (swaps.length === 0) {
      return auditWalletExecutionForensics({
        address,
        swaps: [],
        poolsByAddress: {},
        minuteOhlcvByPool: {},
        hourOhlcvByPool: {},
      });
    }

    const poolVolMap = new Map<string, number>();
    for (const s of swaps) {
      poolVolMap.set(s.poolAddress, (poolVolMap.get(s.poolAddress) ?? 0) + s.volumeUsd);
    }
    const orderedPools = Array.from(poolVolMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([p]) => p);

    const poolMetaRaw = await raceAbort<Record<string, SolanaPoolSummary>>(
      getPoolsMulti(orderedPools.slice(0, 30), fanSignal).catch(() => ({} as Record<string, SolanaPoolSummary>)),
      fanSignal,
      () => ({} as Record<string, SolanaPoolSummary>)
    );

    const poolsByAddress: Record<string, ForensicPoolMeta> = {};
    const crossNum = new Map<string, number>();
    const crossDen = new Map<string, number>();
    for (const [addr, p] of Object.entries(poolMetaRaw)) {
      poolsByAddress[addr] = {
        address: addr,
        name: p.name,
        dex: p.dex,
        baseMint: p.baseMint,
        quoteMint: p.quoteMint,
        reserveUsd: p.reserveUsd,
      };
      if (p.baseMint && p.basePriceUsd > 0 && p.reserveUsd > 0) {
        const w = Math.max(1, p.reserveUsd);
        crossNum.set(p.baseMint, (crossNum.get(p.baseMint) ?? 0) + p.basePriceUsd * w);
        crossDen.set(p.baseMint, (crossDen.get(p.baseMint) ?? 0) + w);
      }
    }

    const crossPoolMidByBaseMint: Record<string, number> = {};
    for (const [mint, num] of crossNum.entries()) {
      const den = crossDen.get(mint) ?? 0;
      if (den > 0) crossPoolMidByBaseMint[mint] = num / den;
    }

    const topPools = orderedPools.slice(0, 5);
    const minuteOhlcvByPool: Record<string, OhlcvBar[]> = {};
    const hourOhlcvByPool: Record<string, OhlcvBar[]> = {};

    await Promise.all(
      topPools.map(async (poolAddr) => {
        const [minRes, hrRes] = await Promise.all([
          raceAbort(
            getPoolOhlcv(poolAddr, 'minute', 1, 240, fanSignal).catch(() => ({ data: [] as OhlcvBar[] })),
            fanSignal,
            () => ({ data: [] as OhlcvBar[] })
          ),
          raceAbort(
            getPoolOhlcv(poolAddr, 'hour', 1, 168, fanSignal).catch(() => ({ data: [] as OhlcvBar[] })),
            fanSignal,
            () => ({ data: [] as OhlcvBar[] })
          ),
        ]);
        if (minRes.data.length > 0) minuteOhlcvByPool[poolAddr] = minRes.data;
        if (hrRes.data.length > 0) hourOhlcvByPool[poolAddr] = hrRes.data;
      })
    );

    return auditWalletExecutionForensics({
      address,
      swaps,
      poolsByAddress,
      minuteOhlcvByPool,
      hourOhlcvByPool,
      crossPoolMidByBaseMint,
    });
  });

  telemetry?.recordCacheState(cachedRes);
  return {
    report: cachedRes.data,
    cached: cachedRes.cached,
    stale: cachedRes.stale,
    fetchedAt: cachedRes.fetchedAt,
    ageSeconds: cachedRes.ageSeconds,
  };
}
