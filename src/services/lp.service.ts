import {
  getPoolDetails,
  getPoolOhlcv,
  getTokenPools,
  getTokenTopHolders,
} from '@/adapters/coingecko';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve, computeRealizedVolatility } from '@/domain/lp/math';
import type { IlCurvePoint, LpPoolEvaluation } from '@/domain/lp/types';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { clampNumber, isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface LpQueryInput {
  mint?: string | null;
  pool?: string | null;
  capital?: string | number | null;
  horizon?: string | number | null;
  lower?: string | number | null;
  upper?: string | number | null;
}

export interface LpServiceResult {
  mint: string;
  poolAddress: string;
  referencePool: SolanaPoolSummary;
  capitalUsd: number;
  horizonDays: number;
  lowerRatio: number;
  upperRatio: number;
  volatility: {
    annualizedVol: number;
    annualizedVolPct: number;
    dailyVolPct: number;
    ohlcvBars: number;
  };
  pools: SolanaPoolSummary[];
  evaluations: LpPoolEvaluation[];
  ilCurve: IlCurvePoint[];
  whaleHolders: WhaleHolderSummary | null;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function runLpService(
  input: LpQueryInput,
  telemetry?: TelemetryContext
): Promise<LpServiceResult> {
  const rawPool = input.pool?.trim() || '';
  const rawMint = input.mint?.trim() || '';

  if (rawPool && !isValidBase58(rawPool)) {
    throw new ServiceHttpError(400, 'Invalid Solana pool address');
  }
  if (rawMint && !isValidBase58(rawMint)) {
    throw new ServiceHttpError(400, 'Invalid Solana mint address');
  }

  const capitalUsd = clampNumber(input.capital, 100, 10_000_000, 10_000);
  const horizonDays = clampNumber(input.horizon, 1, 365, 30);
  const lowerRatio = clampNumber(input.lower, 0.1, 0.99, 0.8);
  const upperRatio = clampNumber(input.upper, 1.01, 10, 1.25);

  telemetry?.addUpstream('coingecko');

  if (rawPool) {
    const [poolRes, ohlcvRes] = await Promise.all([
      getPoolDetails(rawPool),
      getPoolOhlcv(rawPool, 'hour', 1, 168),
    ]);
    telemetry?.recordCacheState(poolRes);
    telemetry?.recordCacheState(ohlcvRes);

    const activeMint = rawMint || poolRes.data.baseMint || PRESET_POOLS[0].baseMint;
    const holdersRes = await getTokenTopHolders(activeMint).catch(() => null);
    const realizedVol = computeRealizedVolatility(ohlcvRes.data);
    const evaluations = evaluateLpPools(
      [poolRes.data],
      realizedVol.annualizedVol,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio
    );
    const ilCurve = buildIlCurve(lowerRatio, upperRatio);

    return {
      mint: activeMint,
      poolAddress: rawPool,
      referencePool: poolRes.data,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio,
      volatility: {
        annualizedVol: realizedVol.annualizedVol,
        annualizedVolPct: realizedVol.annualizedVol * 100,
        dailyVolPct: realizedVol.dailyVol * 100,
        ohlcvBars: realizedVol.barCount,
      },
      pools: [poolRes.data],
      evaluations,
      ilCurve,
      whaleHolders: holdersRes?.data ?? null,
      cached: poolRes.cached && ohlcvRes.cached,
      stale: poolRes.stale || ohlcvRes.stale,
      fetchedAt: Math.min(poolRes.fetchedAt, ohlcvRes.fetchedAt),
      ageSeconds: Math.max(poolRes.ageSeconds, ohlcvRes.ageSeconds),
    };
  }

  const targetMint = rawMint || PRESET_POOLS[0].baseMint;
  const poolsRes = await getTokenPools(targetMint);
  telemetry?.recordCacheState(poolsRes);

  const validPools = poolsRes.data.filter((p) => p.reserveUsd > 0).slice(0, 8);
  if (validPools.length === 0) {
    throw new ServiceHttpError(404, 'No active liquidity pools found for this Solana mint');
  }

  const leadPool = validPools[0];
  const [ohlcvRes, holdersRes] = await Promise.all([
    getPoolOhlcv(leadPool.address, 'hour', 1, 168),
    getTokenTopHolders(targetMint).catch(() => null),
  ]);
  telemetry?.recordCacheState(ohlcvRes);

  const realizedVol = computeRealizedVolatility(ohlcvRes.data);
  const evaluations = evaluateLpPools(
    validPools,
    realizedVol.annualizedVol,
    capitalUsd,
    horizonDays,
    lowerRatio,
    upperRatio
  );
  const ilCurve = buildIlCurve(lowerRatio, upperRatio);

  return {
    mint: targetMint,
    poolAddress: leadPool.address,
    referencePool: leadPool,
    capitalUsd,
    horizonDays,
    lowerRatio,
    upperRatio,
    volatility: {
      annualizedVol: realizedVol.annualizedVol,
      annualizedVolPct: realizedVol.annualizedVol * 100,
      dailyVolPct: realizedVol.dailyVol * 100,
      ohlcvBars: realizedVol.barCount,
    },
    pools: validPools,
    evaluations,
    ilCurve,
    whaleHolders: holdersRes?.data ?? null,
    cached: poolsRes.cached && ohlcvRes.cached,
    stale: poolsRes.stale || ohlcvRes.stale,
    fetchedAt: Math.min(poolsRes.fetchedAt, ohlcvRes.fetchedAt),
    ageSeconds: Math.max(poolsRes.ageSeconds, ohlcvRes.ageSeconds),
  };
}
