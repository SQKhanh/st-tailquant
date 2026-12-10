import { withTtlCache } from '@/adapters/cache';
import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
  getSolanaPoolsDiscovery,
  getTokenPools,
} from '@/adapters/coingecko';
import { auditJupiterSlippageCurve } from '@/adapters/jupiter';
import {
  buildExecutionDepthMatrix,
  MATRIX_BENCHMARK_SYMBOLS,
  type ExecutionMatrixAssetInput,
} from '@/domain/execution/matrix';
import type { ExecutionDepthMatrixResult } from '@/domain/execution/types';
import { PRESET_TOKENS, SOL_MINT, type PresetToken } from '@/domain/shared/presets';
import { clampInt } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface MatrixQueryInput {
  sizeUsd?: string | number | null;
  orderUsd?: string | number | null;
  direction?: string | null;
}

export interface MatrixServiceResult {
  matrix: ExecutionDepthMatrixResult;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function resolveMatrixPoolDepth(
  token: PresetToken,
  signal?: AbortSignal
): Promise<{ reserveUsd: number; volume24hUsd: number; poolAddress: string }> {
  try {
    const cachedRes = await withTtlCache(`matrix:pool-depth:v1:${token.mint}`, 300_000, async () => {
      const primary = await getPoolDetails(token.defaultPool, signal).catch(() => null);
      if (primary?.data && primary.data.reserveUsd > 0) {
        return {
          reserveUsd: primary.data.reserveUsd,
          volume24hUsd: primary.data.volume24hUsd ?? 0,
          poolAddress: primary.data.address || token.defaultPool,
        };
      }

      const tokenPools = await getTokenPools(token.mint, signal).catch(() => null);
      const cleanPool = tokenPools?.data
        ?.filter((p) => p.reserveUsd > 0 && !p.isAnomalyFlagged)
        .sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
      if (cleanPool) {
        return {
          reserveUsd: cleanPool.reserveUsd,
          volume24hUsd: cleanPool.volume24hUsd ?? 0,
          poolAddress: cleanPool.address || token.defaultPool,
        };
      }

      const disc = await getSolanaPoolsDiscovery(signal).catch(() => null);
      const discPools = disc
        ? [...disc.data.bluechips, ...disc.data.trending, ...disc.data.microLongTail]
        : [];
      const fallbackPool = discPools
        .filter((p) => p.baseMint === token.mint && p.reserveUsd > 0 && !p.isAnomalyFlagged)
        .sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
      if (fallbackPool) {
        return {
          reserveUsd: fallbackPool.reserveUsd,
          volume24hUsd: fallbackPool.volume24hUsd ?? 0,
          poolAddress: fallbackPool.address || token.defaultPool,
        };
      }

      throw new Error(`No positive TVL pool found for ${token.symbol}`);
    });
    return cachedRes.data;
  } catch {
    return { reserveUsd: 0, volume24hUsd: 0, poolAddress: token.defaultPool };
  }
}

async function raceWithAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  fallback: () => T
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return fallback();
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => resolve(fallback());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) resolve(fallback());
        else reject(err);
      }
    );
  });
}

async function fetchBenchmarkAsset(
  token: PresetToken,
  orderUsd: number,
  direction: 'buy' | 'sell',
  priceMap: Record<string, { priceUsd: number }>,
  freshSolUsd: number | null,
  signal?: AbortSignal
): Promise<ExecutionMatrixAssetInput> {
  const buildFallbackAsset = (): ExecutionMatrixAssetInput => ({
    symbol: token.symbol,
    name: token.name,
    mint: token.mint,
    poolAddress: token.defaultPool,
    badge: token.badge,
    isRwa: token.symbol === 'NVDAx',
    reserveUsd: 0,
    poolVolume24hUsd: 0,
    referencePriceUsd:
      (token.mint === SOL_MINT ? freshSolUsd : null) || priceMap[token.mint]?.priceUsd || 1,
    crossVenueBasisBps: 0,
    points: [],
    barsHourly: [],
    barsDaily: [],
  });
  if (signal?.aborted) return buildFallbackAsset();

  const metaPromise = Promise.all([
    resolveMatrixPoolDepth(token, signal),
    getPoolDetails(token.defaultPool, signal).catch(() => null),
    getPoolOhlcv(token.defaultPool, 'hour', 1, 168, signal).catch(() => ({ data: [] })),
    getPoolOhlcv(token.defaultPool, 'day', 1, 30, signal).catch(() => ({ data: [] })),
  ]);
  const [depth, poolRes, hourlyRes, dailyRes] = await raceWithAbort(
    metaPromise,
    signal,
    () =>
      [
        { reserveUsd: 0, volume24hUsd: 0, poolAddress: token.defaultPool },
        null,
        { data: [] },
        { data: [] },
      ] as Awaited<typeof metaPromise>
  );

  const refPrice =
    (token.mint === SOL_MINT ? freshSolUsd : null) ||
    priceMap[token.mint]?.priceUsd ||
    poolRes?.data?.basePriceUsd ||
    1;
  if (signal?.aborted) {
    return { ...buildFallbackAsset(), reserveUsd: depth.reserveUsd, poolVolume24hUsd: depth.volume24hUsd, poolAddress: depth.poolAddress, referencePriceUsd: refPrice, barsHourly: hourlyRes.data, barsDaily: dailyRes.data };
  }

  const tiers = Array.from(new Set([100, 1000, 5000, 25000, ...(orderUsd > 100 ? [orderUsd] : [])])).sort(
    (a, b) => a - b
  );
  const jupSignal = signal ?? AbortSignal.timeout(8_500);
  const jupRes = await raceWithAbort(
    auditJupiterSlippageCurve({
      targetMint: token.mint,
      targetDecimals: token.decimals,
      referencePriceUsd: refPrice,
      direction,
      orderTiersUsd: tiers,
      signal: jupSignal,
    }).catch(() => ({ data: { crossVenueBasisBps: 0, points: [] } })),
    jupSignal,
    () => ({ data: { crossVenueBasisBps: 0, points: [] } })
  );

  return {
    symbol: token.symbol,
    name: token.name,
    mint: token.mint,
    poolAddress: depth.poolAddress,
    badge: token.badge,
    isRwa: token.symbol === 'NVDAx',
    reserveUsd: depth.reserveUsd,
    poolVolume24hUsd: depth.volume24hUsd,
    referencePriceUsd: refPrice,
    crossVenueBasisBps: jupRes.data.crossVenueBasisBps,
    points: jupRes.data.points,
    barsHourly: hourlyRes.data,
    barsDaily: dailyRes.data,
  };
}

export async function runExecutionMatrixService(
  input: MatrixQueryInput,
  telemetry?: TelemetryContext
): Promise<MatrixServiceResult> {
  const rawSize = input.sizeUsd ?? input.orderUsd;
  if (rawSize !== undefined && rawSize !== null && rawSize !== '') {
    const num = Number(rawSize);
    if (!Number.isFinite(num) || num < 100) {
      throw new ServiceHttpError(400, 'Invalid matrix sizeUsd parameter');
    }
  }

  const rawDir = (input.direction || 'buy').trim().toLowerCase();
  if (rawDir !== 'buy' && rawDir !== 'sell') {
    throw new ServiceHttpError(400, 'Matrix direction must be "buy" or "sell"');
  }

  const orderUsd = clampInt(rawSize, 1_000, 5_000_000, 25_000);
  const direction = rawDir as 'buy' | 'sell';

  const targets = PRESET_TOKENS.filter((t) =>
    (MATRIX_BENCHMARK_SYMBOLS as readonly string[]).includes(t.symbol)
  );

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const cachedMatrix = await withTtlCache(
    `matrix:full:v2:${orderUsd}:${direction}`,
    45_000,
    async () => {
      const fanSignal = AbortSignal.timeout(8_800);
      const [priceMap, freshSolRes] = await Promise.all([
        getBatchSolanaTokenPrices(targets.map((t) => t.mint)).catch(
          () => ({} as Record<string, { priceUsd: number }>)
        ),
        getFreshSolSpotUsd().catch(() => null),
      ]);
      const freshSolUsd = freshSolRes?.data?.priceUsd ?? null;

      const wave1 = await Promise.all(
        targets.slice(0, 3).map((t) => fetchBenchmarkAsset(t, orderUsd, direction, priceMap, freshSolUsd, fanSignal))
      );
      if (fanSignal.aborted) {
        return buildExecutionDepthMatrix(wave1, orderUsd, direction);
      }
      const wave2 = await Promise.all(
        targets.slice(3).map((t) => fetchBenchmarkAsset(t, orderUsd, direction, priceMap, freshSolUsd, fanSignal))
      );
      return buildExecutionDepthMatrix([...wave1, ...wave2], orderUsd, direction);
    }
  );
  telemetry?.recordCacheState(cachedMatrix);

  return {
    matrix: cachedMatrix.data,
    cached: cachedMatrix.cached,
    stale: cachedMatrix.stale,
    fetchedAt: cachedMatrix.fetchedAt,
    ageSeconds: cachedMatrix.ageSeconds,
  };
}
