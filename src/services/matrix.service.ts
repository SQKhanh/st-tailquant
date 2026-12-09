import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
} from '@/adapters/coingecko';
import { auditJupiterSlippageCurve } from '@/adapters/jupiter';
import {
  buildExecutionDepthMatrix,
  MATRIX_BENCHMARK_SYMBOLS,
  type ExecutionMatrixAssetInput,
} from '@/domain/execution/matrix';
import type { ExecutionDepthMatrixResult } from '@/domain/execution/types';
import { PRESET_TOKENS, SOL_MINT, type PresetToken } from '@/domain/shared/presets';
import { clampNumber } from '@/domain/shared/security';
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

async function fetchBenchmarkAsset(
  token: PresetToken,
  orderUsd: number,
  direction: 'buy' | 'sell',
  priceMap: Record<string, { priceUsd: number }>,
  freshSolUsd: number | null
): Promise<ExecutionMatrixAssetInput> {
  const [poolRes, hourlyRes, dailyRes] = await Promise.all([
    getPoolDetails(token.defaultPool).catch(() => null),
    getPoolOhlcv(token.defaultPool, 'hour', 1, 168).catch(() => ({ data: [] })),
    getPoolOhlcv(token.defaultPool, 'day', 1, 30).catch(() => ({ data: [] })),
  ]);

  const refPrice =
    (token.mint === SOL_MINT ? freshSolUsd : null) ||
    priceMap[token.mint]?.priceUsd ||
    poolRes?.data?.basePriceUsd ||
    1;

  const tiers = Array.from(new Set([100, 1000, 5000, 25000, orderUsd])).sort((a, b) => a - b);
  const jupRes = await auditJupiterSlippageCurve({
    targetMint: token.mint,
    targetDecimals: token.decimals,
    referencePriceUsd: refPrice,
    direction,
    orderTiersUsd: tiers,
  });

  return {
    symbol: token.symbol,
    name: token.name,
    mint: token.mint,
    poolAddress: token.defaultPool,
    badge: token.badge,
    isRwa: token.symbol === 'NVDAx',
    reserveUsd: poolRes?.data?.reserveUsd ?? 0,
    poolVolume24hUsd: poolRes?.data?.volume24hUsd ?? 0,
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

  const orderUsd = clampNumber(rawSize, 1_000, 5_000_000, 25_000);
  const direction = rawDir as 'buy' | 'sell';

  const targets = PRESET_TOKENS.filter((t) =>
    (MATRIX_BENCHMARK_SYMBOLS as readonly string[]).includes(t.symbol)
  );

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const [priceMap, freshSolRes] = await Promise.all([
    getBatchSolanaTokenPrices(targets.map((t) => t.mint)).catch(
      () => ({} as Record<string, { priceUsd: number }>)
    ),
    getFreshSolSpotUsd().catch(() => null),
  ]);
  const freshSolUsd = freshSolRes?.data?.priceUsd ?? null;

  // Staggered 2-wave fan-out keeps Jupiter Lite API well under burst limits
  const wave1 = await Promise.all(
    targets.slice(0, 3).map((t) => fetchBenchmarkAsset(t, orderUsd, direction, priceMap, freshSolUsd))
  );
  const wave2 = await Promise.all(
    targets.slice(3).map((t) => fetchBenchmarkAsset(t, orderUsd, direction, priceMap, freshSolUsd))
  );

  const matrix = buildExecutionDepthMatrix([...wave1, ...wave2], orderUsd, direction);
  return {
    matrix,
    cached: false,
    stale: false,
    fetchedAt: Date.now(),
    ageSeconds: 0,
  };
}
