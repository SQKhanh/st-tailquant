import { getPoolDetails, getPoolOhlcv } from '@/adapters/coingecko';
import { compareAllStrategies, runBacktest } from '@/domain/backtest/engine';
import type {
  BacktestParams,
  BacktestResult,
  BacktestStrategyId,
  ParameterSensitivitySummary,
  StrategyBenchmarkRow,
  WalkForwardValidationReport,
} from '@/domain/backtest/types';
import {
  computeRegimeAttribution,
  computeStrategyStatistics,
  type RegimeAttributionRow,
  type StrategyValidationStatistics,
} from '@/domain/backtest/statistics';
import { runParameterSensitivityGrid, runWalkForwardValidation } from '@/domain/backtest/validation';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { clampNumber, isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import {
  resolveTimeframeSec,
  runBasketCohortMode,
  type BasketBacktestResponse,
} from './backtest-basket.service';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export type { BasketBacktestResponse } from './backtest-basket.service';

export interface BacktestQueryInput {
  mode?: string | null;
  pool?: string | null;
  strategy?: string | null;
  timeframe?: string | null;
  aggregate?: string | number | null;
  limit?: string | number | null;
  capital?: string | number | null;
  positionPct?: string | number | null;
  feeBps?: string | number | null;
  stopLossPct?: string | number | null;
  slippageMult?: string | number | null;
  executionTiming?: string | null;
  customPools?: string | null;
}

export interface SingleBacktestResponse {
  mode: 'single';
  pool: SolanaPoolSummary;
  timeframe: 'day' | 'hour' | 'minute';
  aggregate: number;
  limit: number;
  ohlcvBars: OhlcvBar[];
  result: BacktestResult;
  benchmarks: StrategyBenchmarkRow[];
  walkForward: WalkForwardValidationReport;
  sensitivity: ParameterSensitivitySummary;
  statistics: StrategyValidationStatistics;
  regimes: RegimeAttributionRow[];
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

const VALID_STRATEGIES = new Set<BacktestStrategyId>([
  'ema_breakout',
  'zscore_reversion',
  'volume_regime',
]);

function normalizeBacktestQuery(input: BacktestQueryInput) {
  const mode = input.mode === 'basket' ? ('basket' as const) : ('single' as const);
  const rawStrat = (input.strategy || 'ema_breakout') as BacktestStrategyId;
  const strategy: BacktestStrategyId = VALID_STRATEGIES.has(rawStrat) ? rawStrat : 'ema_breakout';
  const rawTf = input.timeframe || (mode === 'basket' ? 'day' : 'hour');
  const timeframe: 'day' | 'hour' | 'minute' =
    rawTf === 'day' || rawTf === 'minute' ? rawTf : 'hour';
  const defaultLimit = timeframe === 'day' ? 90 : timeframe === 'minute' ? 120 : 168;

  return {
    mode,
    poolAddress: (input.pool || PRESET_POOLS[0].address).trim(),
    strategy,
    timeframe,
    aggregate: clampNumber(input.aggregate, 1, 24, 1),
    limit: clampNumber(input.limit, 30, 500, defaultLimit),
    capitalUsd: clampNumber(input.capital, 100, 10_000_000, 10_000),
    positionPct: clampNumber(input.positionPct, 1, 100, 50),
    feeBps: clampNumber(input.feeBps, 0, 500, 25),
    stopLossPct: clampNumber(input.stopLossPct, 1, 50, 8),
    slippageMultiplier: clampNumber(input.slippageMult, 1, 5, 1),
    executionTiming:
      input.executionTiming === 'next_open' ? ('next_open' as const) : ('close' as const),
    customPoolsRaw: input.customPools || '',
  };
}

async function runSinglePoolMode(
  q: ReturnType<typeof normalizeBacktestQuery>,
  telemetry?: TelemetryContext
): Promise<SingleBacktestResponse> {
  if (!isValidBase58(q.poolAddress)) {
    throw new ServiceHttpError(400, 'Invalid Solana pool address');
  }

  telemetry?.addUpstream('coingecko');
  const [poolRes, ohlcvInitial] = await Promise.all([
    getPoolDetails(q.poolAddress),
    getPoolOhlcv(q.poolAddress, q.timeframe, q.aggregate, q.limit),
  ]);

  let ohlcvRes = ohlcvInitial;
  let usedTimeframe = q.timeframe;
  if (ohlcvRes.data.length < 15 && q.timeframe === 'hour') {
    const dailyRes = await getPoolOhlcv(q.poolAddress, 'day', 1, Math.min(q.limit, 180));
    if (dailyRes.data.length > ohlcvRes.data.length) {
      ohlcvRes = dailyRes;
      usedTimeframe = 'day';
    }
  }

  if (ohlcvRes.data.length < 6) {
    throw new ServiceHttpError(404, 'Pool returned insufficient historical OHLCV candles');
  }

  telemetry?.recordCacheState(poolRes);
  telemetry?.recordCacheState(ohlcvRes);

  const params: BacktestParams = {
    strategy: q.strategy,
    capitalUsd: q.capitalUsd,
    positionPct: q.positionPct,
    feeBps: q.feeBps > 0 ? q.feeBps : poolRes.data.feeTierBps,
    stopLossPct: q.stopLossPct,
    poolReserveUsd: poolRes.data.reserveUsd,
    timeframeSeconds: resolveTimeframeSec(usedTimeframe, q.aggregate),
    slippageMultiplier: q.slippageMultiplier,
    executionTiming: q.executionTiming,
  };

  const result = runBacktest(poolRes.data.address, poolRes.data.name, ohlcvRes.data, params);
  const { strategy: _unused, ...baseParams } = params;
  void _unused;

  const benchmarks = compareAllStrategies(
    poolRes.data.address,
    poolRes.data.name,
    ohlcvRes.data,
    baseParams
  );
  const walkForward = runWalkForwardValidation(
    poolRes.data.address,
    poolRes.data.name,
    ohlcvRes.data,
    params
  );
  const sensitivity = runParameterSensitivityGrid(
    poolRes.data.address,
    poolRes.data.name,
    ohlcvRes.data,
    params
  );
  const statistics = computeStrategyStatistics({
    bars: ohlcvRes.data,
    equityCurve: result.equityCurve,
    observedAnnualSharpe: result.sharpeRatio,
    trialAnnualSharpes: [
      ...benchmarks.map((b) => b.sharpeRatio),
      ...sensitivity.cells.map((c) => c.oosSharpeRatio),
    ],
    historicalVar95Pct: result.var95Pct,
    historicalCvar99Pct: result.cvar99Pct,
    trialsCount: benchmarks.length + sensitivity.cells.length,
  });
  const regimes = computeRegimeAttribution(result.equityCurve);

  return {
    mode: 'single',
    pool: poolRes.data,
    timeframe: usedTimeframe,
    aggregate: q.aggregate,
    limit: q.limit,
    ohlcvBars: ohlcvRes.data,
    result,
    benchmarks,
    walkForward,
    sensitivity,
    statistics,
    regimes,
    cached: poolRes.cached && ohlcvRes.cached,
    stale: poolRes.stale || ohlcvRes.stale,
    fetchedAt: Math.min(poolRes.fetchedAt, ohlcvRes.fetchedAt),
    ageSeconds: Math.max(poolRes.ageSeconds, ohlcvRes.ageSeconds),
  };
}

export async function runBacktestService(
  input: BacktestQueryInput,
  telemetry?: TelemetryContext
): Promise<SingleBacktestResponse | BasketBacktestResponse> {
  const q = normalizeBacktestQuery(input);
  return q.mode === 'basket' ? runBasketCohortMode(q, telemetry) : runSinglePoolMode(q, telemetry);
}
