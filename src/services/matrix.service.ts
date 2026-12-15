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
import type { SolanaPoolSummary } from '@/domain/shared/types';
import { orderNotional, orderTiers, referenceForMint } from './execution-input';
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
  signal?: AbortSignal,
  details?: Promise<Awaited<ReturnType<typeof getPoolDetails>> | null>
): Promise<{ reserveUsd: number; volume24hUsd: number; poolAddress: string }> {
  const matches = (p: SolanaPoolSummary) =>
    (p.baseMint === token.mint || p.quoteMint === token.mint) &&
    !p.isAnomalyFlagged && Number.isFinite(p.reserveUsd) && p.reserveUsd > 0;
  const deepest = (pools?: SolanaPoolSummary[]) =>
    pools?.filter(matches).sort((a,b) => b.reserveUsd - a.reserveUsd)[0];
  try {
    const cachedRes = await withTtlCache(`matrix:pool-depth:v2:${token.mint}`, 300_000, async () => {
      const primary = await (details ?? getPoolDetails(token.defaultPool, signal).catch(() => null));
      let pool = primary?.data && !primary.stale && matches(primary.data) ? primary.data : undefined;
      if (!pool && !signal?.aborted) {
        const tokenPools = await getTokenPools(token.mint, signal).catch(() => null);
        if (!tokenPools?.stale) pool = deepest(tokenPools?.data);
      }
      if (!pool && !signal?.aborted) {
        const disc = await getSolanaPoolsDiscovery(signal).catch(() => null);
        if (disc && !disc.stale) {
          pool = deepest([...disc.data.bluechips, ...disc.data.trending, ...disc.data.microLongTail]);
        }
      }
      if (!pool) throw new Error('No verified pool depth');
      return {
        reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd ?? 0,
        poolAddress: pool.address || token.defaultPool,
      };
    });
    if (cachedRes.stale) throw new Error('Pool depth unavailable');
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
  priceMap: Promise<Record<string, { priceUsd: number }>>,
  freshSol: Promise<number | null>,
  signal: AbortSignal
): Promise<ExecutionMatrixAssetInput> {
  const fallback: ExecutionMatrixAssetInput = {
    symbol: token.symbol, name: token.name, mint: token.mint,
    poolAddress: token.defaultPool, badge: token.badge, isRwa: token.symbol === 'NVDAx',
    reserveUsd: 0, poolVolume24hUsd: 0, referencePriceUsd: null,
    unavailableReason: 'Timed out', crossVenueBasisBps: 0, points: [], barsHourly: [], barsDaily: [],
  };
  if (signal.aborted) return fallback;

  const details = getPoolDetails(token.defaultPool, signal).catch(() => null);
  const quotes = async () => {
    // Only SOL needs the extra spot feed. Price and metadata fetches overlap,
    // but never start a quote without a verified reference for this mint.
    const spot = token.mint === SOL_MINT ? await freshSol : null;
    const price = referenceForMint(token.mint, spot)
      ?? referenceForMint(token.mint, (await priceMap)[token.mint]?.priceUsd);
    const pool = price === null ? await details : null;
    const ref = referenceForMint(token.mint, price, pool?.stale || pool?.data.isAnomalyFlagged ? null : pool?.data);
    if (signal.aborted || ref === null) return { ref, curve: null };
    const curve = await auditJupiterSlippageCurve({
      targetMint: token.mint, targetDecimals: token.decimals, referencePriceUsd: ref,
      direction, orderTiersUsd: orderTiers(orderUsd), signal,
    }).catch(() => null);
    return { ref, curve: curve?.stale ? null : curve?.data };
  };
  const pending = Promise.all([
    quotes(), details,
    resolveMatrixPoolDepth(token, signal, details),
    getPoolOhlcv(token.defaultPool, 'hour', 1, 168, signal).catch(() => null),
    getPoolOhlcv(token.defaultPool, 'day', 1, 30, signal).catch(() => null),
  ]);
  const result = await raceWithAbort<Awaited<typeof pending> | null>(
    pending, signal, () => null
  );
  if (!result || signal.aborted) return fallback;
  const [{ ref, curve }, primary, depth, hourly, daily] = result;
  const sameBase = !primary?.stale && !primary?.data.isAnomalyFlagged && primary?.data.baseMint === token.mint;
  const exact = curve?.points.find(p => p.orderUsd === orderUsd);
  const measured = exact && !exact.error && exact.slippageBps != null && !exact.unroutable;
  return {
    ...fallback, poolAddress: depth.poolAddress, reserveUsd: depth.reserveUsd,
    poolVolume24hUsd: depth.volume24hUsd, referencePriceUsd: ref,
    unavailableReason: ref === null ? 'Reference unavailable' : measured ? undefined : 'Quotes unavailable',
    crossVenueBasisBps: curve?.crossVenueBasisBps ?? 0, points: curve?.points ?? [],
    barsHourly: sameBase && !hourly?.stale ? hourly?.data ?? [] : [],
    barsDaily: sameBase && !daily?.stale ? daily?.data ?? [] : [],
  };
}

export async function runExecutionMatrixService(
  input: MatrixQueryInput,
  telemetry?: TelemetryContext
): Promise<MatrixServiceResult> {
  const orderUsd = orderNotional(input.sizeUsd ?? input.orderUsd);
  const rawDir = (input.direction || 'buy').trim().toLowerCase();
  if (rawDir !== 'buy' && rawDir !== 'sell') {
    throw new ServiceHttpError(400, 'Matrix direction must be "buy" or "sell"');
  }

  const direction = rawDir as 'buy' | 'sell';

  const targets = PRESET_TOKENS.filter((t) =>
    (MATRIX_BENCHMARK_SYMBOLS as readonly string[]).includes(t.symbol)
  );

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const cachedMatrix = await withTtlCache(
    `matrix:full:v6:${orderUsd}:${direction}`,
    45_000,
    async () => {
      const fanSignal = AbortSignal.timeout(8_800);
      const priceMap = getBatchSolanaTokenPrices(targets.map(t => t.mint), true).catch(() => ({}));
      const freshSol = getFreshSolSpotUsd().then(r => r.stale ? null : r.data.priceUsd).catch(() => null);
      const rows: ExecutionMatrixAssetInput[] = [];
      let next = 0;
      // Keep at most three assets active. Refill each slot independently so
      // a single slow quote cannot hold up the remaining two benchmarks.
      const worker = async () => {
        while (next < targets.length) {
          const i = next++;
          rows[i] = await fetchBenchmarkAsset(targets[i], orderUsd, direction, priceMap, freshSol, fanSignal);
        }
      };
      await Promise.all(Array.from({ length: 3 }, worker));
      return buildExecutionDepthMatrix(rows, orderUsd, direction);
    },
    { shouldCache: matrix => !matrix.rows.some(row => row.unavailableReason) }
  );
  if (cachedMatrix.stale) throw new ServiceHttpError(503, 'Fresh matrix quotes unavailable');
  telemetry?.recordCacheState(cachedMatrix);

  return {
    matrix: cachedMatrix.data,
    cached: cachedMatrix.cached,
    stale: cachedMatrix.stale,
    fetchedAt: cachedMatrix.fetchedAt,
    ageSeconds: cachedMatrix.ageSeconds,
  };
}
