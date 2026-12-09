import {
  getDerivativesTickers,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
  getTokenPools,
  getTokenTopHolders,
} from '@/adapters/coingecko';
import { analyzeDerivativesDivergence } from '@/domain/execution/flow-derivatives';
import {
  computeBreakEvenVolatilityPct,
  computeDeltaHedgedLpCarry,
  type BreakEvenVolatilityReport,
  type DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve } from '@/domain/lp/math';
import type { IlCurvePoint, LpPoolEvaluation } from '@/domain/lp/types';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { clampNumber, isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import { buildVolatilityProfile, type VolatilityEstimatorReport } from '@/domain/shared/volatility';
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
  hedgedCarry: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  pools: SolanaPoolSummary[];
  evaluations: LpPoolEvaluation[];
  ilCurve: IlCurvePoint[];
  whaleHolders: WhaleHolderSummary | null;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

async function computeHedgedCarrySummary(
  topClean: LpPoolEvaluation | undefined,
  leadPool: SolanaPoolSummary,
  realizedVolPct: number,
  horizonDays: number
): Promise<(BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null> {
  if (!topClean) return null;
  const breakEven = computeBreakEvenVolatilityPct({
    effectiveRangeFeeAprPct: topClean.effectiveRangeFeeAprPct,
    clmmEfficiencyMultiplier: topClean.clmmEfficiencyMultiplier,
    timeInRangeProbPct: topClean.timeInRangeProbPct,
    realizedVolPct,
  });

  const [derivsRes, solSpotRes] = await Promise.all([
    getDerivativesTickers().catch(() => null),
    getFreshSolSpotUsd().catch(() => null),
  ]);
  let perpAnnualFundingPct = 0;
  let perpVenue = 'Solana Perp Benchmark';
  if (derivsRes?.data) {
    const solBenchmarkUsd = solSpotRes?.data?.priceUsd ?? 0;
    const primary = analyzeDerivativesDivergence(derivsRes.data, leadPool.baseSymbol, leadPool.basePriceUsd);
    const chosen =
      primary.venueCount > 0 || leadPool.baseSymbol === 'SOL'
        ? primary
        : analyzeDerivativesDivergence(derivsRes.data, 'SOL', solBenchmarkUsd);
    if (chosen.venueCount > 0) {
      perpAnnualFundingPct = chosen.annualizedFundingPct;
      perpVenue = chosen.tickers[0]?.market || perpVenue;
    }
  }

  const carry = computeDeltaHedgedLpCarry({
    effectiveRangeFeeAprPct: topClean.effectiveRangeFeeAprPct,
    expectedLvrCostHorizonPct: topClean.expectedLvrCostPct,
    rebalanceDragHorizonPct: topClean.rebalanceDragPct,
    horizonDays,
    perpAnnualFundingPct,
    perpVenue,
    shortHedgeRatio: 0.5,
  });
  return { ...breakEven, ...carry };
}

async function finalizeLpPayload(params: {
  mint: string;
  poolAddress: string;
  pools: SolanaPoolSummary[];
  ohlcvBars: OhlcvBar[];
  holders: WhaleHolderSummary | null;
  capitalUsd: number;
  horizonDays: number;
  lowerRatio: number;
  upperRatio: number;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}): Promise<LpServiceResult> {
  const volEstimators = buildVolatilityProfile(params.ohlcvBars);
  const evaluations = evaluateLpPools(
    params.pools,
    volEstimators.annualizedVol,
    params.capitalUsd,
    params.horizonDays,
    params.lowerRatio,
    params.upperRatio
  );
  const topClean = evaluations.find((e) => !e.isAnomalyFlagged) ?? evaluations[0];
  const hedgedCarry = await computeHedgedCarrySummary(
    topClean,
    params.pools[0],
    volEstimators.annualizedVol * 100,
    params.horizonDays
  );

  return {
    mint: params.mint,
    poolAddress: params.poolAddress,
    referencePool: params.pools[0],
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
    hedgedCarry,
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
  telemetry?: TelemetryContext
): Promise<LpServiceResult> {
  const rawPool = input.pool?.trim() || '';
  const rawMint = input.mint?.trim() || '';
  if (rawPool && !isValidBase58(rawPool)) throw new ServiceHttpError(400, 'Invalid Solana pool address');
  if (rawMint && !isValidBase58(rawMint)) throw new ServiceHttpError(400, 'Invalid Solana mint address');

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
    return finalizeLpPayload({
      mint: activeMint,
      poolAddress: rawPool,
      pools: [poolRes.data],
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
  const poolsRes = await getTokenPools(targetMint);
  telemetry?.recordCacheState(poolsRes);
  const validPools = poolsRes.data.filter((p) => p.reserveUsd > 0).slice(0, 8);
  if (validPools.length === 0) throw new ServiceHttpError(404, 'No active liquidity pools found for this Solana mint');

  const leadPool = validPools[0];
  const [ohlcvRes, holdersRes] = await Promise.all([
    getPoolOhlcv(leadPool.address, 'hour', 1, 168),
    getTokenTopHolders(targetMint).catch(() => null),
  ]);
  telemetry?.recordCacheState(ohlcvRes);
  return finalizeLpPayload({
    mint: targetMint,
    poolAddress: leadPool.address,
    pools: validPools,
    ohlcvBars: ohlcvRes.data,
    holders: holdersRes?.data ?? null,
    capitalUsd,
    horizonDays,
    lowerRatio,
    upperRatio,
    cached: poolsRes.cached && ohlcvRes.cached,
    stale: poolsRes.stale || ohlcvRes.stale,
    fetchedAt: Math.min(poolsRes.fetchedAt, ohlcvRes.fetchedAt),
    ageSeconds: Math.max(poolsRes.ageSeconds, ohlcvRes.ageSeconds),
  });
}
