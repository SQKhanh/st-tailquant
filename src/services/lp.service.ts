import { withTtlCache } from '@/adapters/cache';
import { getPoolDetails, getTokenPools, getTokenTopHolders } from '@/adapters/coingecko';
import {
  type BreakEvenVolatilityReport,
  type DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve } from '@/domain/lp/math';
import {
  buildRangeWidthFrontier,
  simulateEmpiricalLpPathReplay,
  type EmpiricalLpPathReplayResult,
  type RangeWidthFrontierReport,
} from '@/domain/lp/path-replay';
import type { IlCurvePoint, LpPoolEvaluation } from '@/domain/lp/types';
import { PRESET_POOLS, PRESET_TOKENS } from '@/domain/shared/presets';
import { clampInt, clampNumber, isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import { buildVolatilityProfile, type VolatilityEstimatorReport } from '@/domain/shared/volatility';
import {
  buildServerHedgedCarrySummary,
  fetchPairRatioOhlcv,
  fetchSecondaryVolByPool,
} from './lp-pair-vol';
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
  volEstimators: VolatilityEstimatorReport;
  volByPool?: Record<string, number>;
  hedgedCarry: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  empiricalReplay: EmpiricalLpPathReplayResult;
  rangeFrontier: RangeWidthFrontierReport;
  ohlcvBars: OhlcvBar[];
  pools: SolanaPoolSummary[];
  evaluations: LpPoolEvaluation[];
  ilCurve: IlCurvePoint[];
  whaleHolders: WhaleHolderSummary | null;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export function selectCanonicalPoolsForMint(
  mint: string,
  rawPools: SolanaPoolSummary[],
  limit = 8
): SolanaPoolSummary[] {
  const clean = rawPools.filter((p) => !p.isAnomalyFlagged && p.reserveUsd >= 5_000);
  const poolSet = clean.length > 0 ? clean : rawPools.filter((p) => p.reserveUsd > 0 && !p.isAnomalyFlagged);
  const fallbackList = poolSet.length > 0 ? poolSet : rawPools.filter((p) => p.reserveUsd > 0);

  const canonicalAddr = PRESET_TOKENS.find((t) => t.mint === mint)?.defaultPool;
  return [...fallbackList]
    .sort((a, b) => {
      if (canonicalAddr && a.address === canonicalAddr) return -1;
      if (canonicalAddr && b.address === canonicalAddr) return 1;
      return b.reserveUsd - a.reserveUsd;
    })
    .slice(0, limit);
}

function validateLpBounds(input: LpQueryInput) {
  if (input.capital !== undefined && input.capital !== null && input.capital !== '') {
    const cap = Number(input.capital);
    if (!Number.isFinite(cap) || cap <= 0) {
      throw new ServiceHttpError(400, 'LP capital must be a positive USD value (>= $100).');
    }
  }
  if (input.horizon !== undefined && input.horizon !== null && input.horizon !== '') {
    const h = Number(input.horizon);
    if (!Number.isFinite(h) || h < 1 || h > 365) {
      throw new ServiceHttpError(400, 'LP horizon must be between 1 and 365 days.');
    }
  }
  const hasLower = input.lower !== undefined && input.lower !== null && input.lower !== '';
  const hasUpper = input.upper !== undefined && input.upper !== null && input.upper !== '';
  const lowerVal = hasLower ? Number(input.lower) : DEFAULT_LP_RANGE.lowerRatio;
  const upperVal = hasUpper ? Number(input.upper) : DEFAULT_LP_RANGE.upperRatio;
  if ((hasLower && (!Number.isFinite(lowerVal) || lowerVal <= 0)) || (hasUpper && (!Number.isFinite(upperVal) || upperVal <= 0))) {
    throw new ServiceHttpError(400, 'LP range bounds (lower/upper ratios) must be positive numbers.');
  }
  if (lowerVal >= upperVal) {
    throw new ServiceHttpError(400, 'LP lower price ratio must be strictly below upper ratio (lower < upper).');
  }
}

async function finalizeLpPayload(params: {
  mint: string;
  poolAddress: string;
  pools: SolanaPoolSummary[];
  leadPool: SolanaPoolSummary;
  ohlcvBars: OhlcvBar[];
  holders: WhaleHolderSummary | null;
  volByPool?: Record<string, number>;
  capitalUsd: number;
  horizonDays: number;
  lowerRatio: number;
  upperRatio: number;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}): Promise<LpServiceResult> {
  const volEstimators = buildVolatilityProfile(params.ohlcvBars.slice(-168));
  const volByPool = { [params.leadPool.address]: volEstimators.annualizedVol, ...(params.volByPool || {}) };
  const evaluations = evaluateLpPools(
    params.pools,
    volEstimators.annualizedVol,
    params.capitalUsd,
    params.horizonDays,
    params.lowerRatio,
    params.upperRatio,
    volByPool
  );
  const topEval = evaluations.find((e) => e.poolAddress === params.leadPool.address) ?? evaluations[0];
  const hedgedCarry = await buildServerHedgedCarrySummary(
    topEval,
    params.leadPool,
    volEstimators.annualizedVol * 100,
    params.horizonDays,
    params.lowerRatio,
    params.upperRatio
  );
  const replayInputs = {
    bars: params.ohlcvBars,
    capitalUsd: params.capitalUsd,
    fullRangeFeeAprPct: topEval?.fullRangeFeeAprPct ?? 0,
    feeTierBps: params.leadPool.feeTierBps ?? 25,
    reserveUsd: params.leadPool.reserveUsd,
    horizonDays: params.horizonDays,
  };
  const empiricalReplay = simulateEmpiricalLpPathReplay({
    ...replayInputs,
    lowerRatio: params.lowerRatio,
    upperRatio: params.upperRatio,
  });
  const rangeFrontier = buildRangeWidthFrontier(replayInputs);

  return {
    mint: params.mint,
    poolAddress: params.poolAddress,
    referencePool: params.leadPool,
    capitalUsd: params.capitalUsd,
    horizonDays: params.horizonDays,
    lowerRatio: params.lowerRatio,
    upperRatio: params.upperRatio,
    volatility: {
      annualizedVol: volEstimators.annualizedVol,
      annualizedVolPct: volEstimators.annualizedVol * 100,
      dailyVolPct: volEstimators.dailyVol * 100,
      ohlcvBars: volEstimators.barCount,
    },
    volEstimators,
    volByPool,
    hedgedCarry,
    empiricalReplay,
    rangeFrontier,
    ohlcvBars: params.ohlcvBars,
    pools: params.pools,
    evaluations,
    ilCurve: buildIlCurve(params.lowerRatio, params.upperRatio),
    whaleHolders: params.holders,
    cached: params.cached,
    stale: params.stale,
    fetchedAt: params.fetchedAt,
    ageSeconds: params.ageSeconds,
  };
}

export async function runLpService(
  input: LpQueryInput,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<LpServiceResult> {
  const rawPool = input.pool?.trim() || '';
  const rawMint = input.mint?.trim() || '';
  if (rawPool && !isValidBase58(rawPool)) throw new ServiceHttpError(400, 'Invalid Solana pool address');
  if (rawMint && !isValidBase58(rawMint)) throw new ServiceHttpError(400, 'Invalid Solana mint address');
  validateLpBounds(input);

  const capitalUsd = clampInt(input.capital, 100, 10_000_000, 10_000);
  const horizonDays = clampInt(input.horizon, 1, 365, 30);
  const lowerRatio = clampNumber(input.lower, 0.05, 5, DEFAULT_LP_RANGE.lowerRatio);
  const upperRatio = clampNumber(input.upper, lowerRatio + 0.005, 10, DEFAULT_LP_RANGE.upperRatio);
  telemetry?.addUpstream('coingecko');

  if (rawPool) {
    const [poolRes, ohlcvRes] = await Promise.all([
      getPoolDetails(rawPool, signal),
      fetchPairRatioOhlcv(rawPool, signal, 720),
    ]);
    telemetry?.recordCacheState(poolRes);
    telemetry?.recordCacheState(ohlcvRes);
    const activeMint = rawMint || poolRes.data.baseMint || PRESET_POOLS[0].baseMint;
    const holdersRes = await getTokenTopHolders(activeMint).catch(() => null);
    return finalizeLpPayload({
      mint: activeMint,
      poolAddress: rawPool,
      pools: [poolRes.data],
      leadPool: poolRes.data,
      ohlcvBars: ohlcvRes.data,
      holders: holdersRes?.data ?? null,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio,
      cached: poolRes.cached && ohlcvRes.cached,
      stale: poolRes.stale || ohlcvRes.stale,
      fetchedAt: Math.min(poolRes.fetchedAt, ohlcvRes.fetchedAt),
      ageSeconds: Math.max(poolRes.ageSeconds, ohlcvRes.ageSeconds),
    });
  }

  const targetMint = rawMint || PRESET_POOLS[0].baseMint;
  const cacheKey = `lp:report:v1:${targetMint}:${lowerRatio.toFixed(4)}:${upperRatio.toFixed(4)}:${capitalUsd}:${horizonDays}`;
  const cachedPayload = await withTtlCache(cacheKey, 30_000, async () => {
    const canonicalPoolAddr = PRESET_TOKENS.find((t) => t.mint === targetMint)?.defaultPool;
    const [poolsRes, canonicalPoolRes] = await Promise.all([
      getTokenPools(targetMint),
      canonicalPoolAddr ? getPoolDetails(canonicalPoolAddr).catch(() => null) : Promise.resolve(null),
    ]);
    const combinedRaw = canonicalPoolRes?.data
      ? [canonicalPoolRes.data, ...poolsRes.data.filter((p) => p.address !== canonicalPoolRes.data.address)]
      : poolsRes.data;
    const validPools = selectCanonicalPoolsForMint(targetMint, combinedRaw, 8);
    if (validPools.length === 0) {
      throw new ServiceHttpError(404, 'No active clean liquidity pools found for this Solana mint');
    }
    let chosenLead = validPools[0];
    let ohlcvRes = await fetchPairRatioOhlcv(chosenLead.address, undefined, 720);
    if (ohlcvRes.data.length < 24 && validPools.length > 1) {
      for (const candidate of validPools.slice(1, 3)) {
        const nextOhlcv = await fetchPairRatioOhlcv(candidate.address, undefined, 720).catch(() => null);
        if (nextOhlcv && nextOhlcv.data.length >= 24) {
          chosenLead = candidate;
          ohlcvRes = nextOhlcv;
          break;
        }
      }
    }
    const orderedPools = [chosenLead, ...validPools.filter((p) => p.address !== chosenLead.address)];
    const leadVol = buildVolatilityProfile(ohlcvRes.data.slice(-168)).annualizedVol;
    const [holdersRes, volByPool] = await Promise.all([
      getTokenTopHolders(targetMint).catch(() => null),
      fetchSecondaryVolByPool(orderedPools, chosenLead.address, leadVol),
    ]);
    return finalizeLpPayload({
      mint: targetMint,
      poolAddress: chosenLead.address,
      pools: orderedPools,
      leadPool: chosenLead,
      ohlcvBars: ohlcvRes.data,
      holders: holdersRes?.data ?? null,
      volByPool,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio,
      cached: poolsRes.cached && ohlcvRes.cached,
      stale: poolsRes.stale || ohlcvRes.stale,
      fetchedAt: Math.min(poolsRes.fetchedAt, ohlcvRes.fetchedAt),
      ageSeconds: Math.max(poolsRes.ageSeconds, ohlcvRes.ageSeconds),
    });
  });

  telemetry?.recordCacheState(cachedPayload);
  return {
    ...cachedPayload.data,
    cached: cachedPayload.cached || cachedPayload.data.cached,
    stale: cachedPayload.stale || cachedPayload.data.stale,
    fetchedAt: cachedPayload.fetchedAt,
    ageSeconds: cachedPayload.ageSeconds,
  };
}
