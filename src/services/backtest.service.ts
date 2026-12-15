import { getPoolDetails, getPoolOhlcv } from '@/adapters/coingecko';
import { compareAllStrategies, runBacktest } from '@/domain/backtest/engine';
import type {
  BacktestParams,
  BacktestResult,
  BacktestStrategyId,
  ParameterSensitivitySummary,
  SingleRunMeta,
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
import { clampInt, isValidBase58 } from '@/domain/shared/security';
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
  singleMeta: SingleRunMeta;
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
  'rsi_reversion',
  'donchian_breakout',
  'zscore_reversion',
  'volume_regime',
  'buy_and_hold',
]);

function checkNumericInput(raw: string | number | null | undefined, min: number, max: number, label: string) {
  if (raw === undefined || raw === null || raw === '') return;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ServiceHttpError(400, `${label} must be between ${min} and ${max}`);
  }
}

function normalizeBacktestQuery(input: BacktestQueryInput) {
  checkNumericInput(input.capital, 100, 10_000_000, 'Capital');
  checkNumericInput(input.positionPct, 1, 100, 'Position %');
  checkNumericInput(input.feeBps, 0, 500, 'Fee (bps)');
  checkNumericInput(input.stopLossPct, 1, 50, 'Stop Loss %');

  const mode = input.mode === 'basket' ? ('basket' as const) : ('single' as const);
  const rawStrat = (input.strategy || 'ema_breakout') as BacktestStrategyId;
  const strategy: BacktestStrategyId = VALID_STRATEGIES.has(rawStrat) ? rawStrat : 'ema_breakout';
  const rawTf = (input.timeframe || (mode === 'basket' ? 'day' : 'hour')).trim().toLowerCase();
  let timeframe: 'day' | 'hour' | 'minute' = 'hour';
  let derivedAgg = 1;
  if (rawTf === 'day' || rawTf === '1d') {
    timeframe = 'day';
  } else if (rawTf === 'minute' || rawTf === '15m') {
    timeframe = 'minute';
    derivedAgg = 15;
  } else if (rawTf === '4h') {
    timeframe = 'hour';
    derivedAgg = 4;
  }
  const aggregate =
    input.aggregate !== undefined && input.aggregate !== null && input.aggregate !== ''
      ? clampInt(input.aggregate, 1, 24, derivedAgg)
      : derivedAgg;
  const defaultLimit =
    timeframe === 'day' ? 90 : timeframe === 'minute' ? 160 : aggregate >= 4 ? 180 : 168;

  return {
    mode,
    poolAddress: (input.pool || PRESET_POOLS[0].address).trim(),
    strategy,
    timeframe,
    aggregate,
    limit: clampInt(input.limit, 30, 500, defaultLimit),
    capitalUsd: clampInt(input.capital, 100, 10_000_000, 10_000),
    positionPct: clampInt(input.positionPct, 1, 100, 50),
    feeBps: clampInt(input.feeBps, 0, 500, 25),
    stopLossPct: clampInt(input.stopLossPct, 1, 50, 8),
    slippageMultiplier: clampInt(input.slippageMult, 1, 5, 1),
    executionTiming:
      input.executionTiming === 'next_open' ? ('next_open' as const) : ('close' as const),
    customPoolsRaw: input.customPools || '',
  };
}

async function runSinglePoolMode(
  q: ReturnType<typeof normalizeBacktestQuery>,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<SingleBacktestResponse> {
  if (!isValidBase58(q.poolAddress)) {
    throw new ServiceHttpError(400, 'Invalid Solana pool address');
  }

  telemetry?.addUpstream('coingecko');
  const [poolRes, ohlcvInitial] = await Promise.all([
    getPoolDetails(q.poolAddress, signal),
    getPoolOhlcv(q.poolAddress, q.timeframe, q.aggregate, q.limit, signal),
  ]);

  if (poolRes.data.address !== q.poolAddress) {
    throw new ServiceHttpError(502, 'Pool details did not match the requested address.');
  }
  const { timeframe, aggregate, limit, capitalUsd, feeBps, positionPct, stopLossPct, slippageMultiplier, executionTiming } = q;
  const requested = { timeframe, aggregate, limit };
  const singleMeta: SingleRunMeta = {
    requested, actual: requested, fallback: null, capitalUsd, positionPct, feeBps,
    appliedFeeBps: feeBps || poolRes.data.feeTierBps, stopLossPct, slippageMultiplier, executionTiming,
  };
  let ohlcvRes = ohlcvInitial;
  if (ohlcvRes.data.length < 15 && timeframe === 'hour') {
    const dailyLimit = Math.min(limit, 180);
    const daily = await getPoolOhlcv(q.poolAddress, 'day', 1, dailyLimit, signal).catch(err => {
      if (signal?.aborted) throw err;
      if (ohlcvInitial.data.length < 6) {
        throw new ServiceHttpError(503, 'Fewer than six hourly bars and daily history unavailable.');
      }
      return null;
    });
    if (daily && daily.data.length > ohlcvInitial.data.length) {
      ohlcvRes = daily;
      singleMeta.actual = { timeframe: 'day', aggregate: 1, limit: dailyLimit };
      singleMeta.fallback = 'daily';
    } else {
      singleMeta.fallback = daily ? 'no-longer-history' : 'daily-unavailable';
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
    feeBps: singleMeta.appliedFeeBps,
    stopLossPct: q.stopLossPct,
    poolReserveUsd: poolRes.data.reserveUsd,
    timeframeSeconds: resolveTimeframeSec(singleMeta.actual.timeframe, singleMeta.actual.aggregate),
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
  // An idle rule retains the cash baseline for trial calibration only.
  const gridTrials = sensitivity.fullSampleTrialSharpes ?? sensitivity.cells.map(c => c.oosSharpeRatio ?? 0);
  const statistics = computeStrategyStatistics({
    bars: ohlcvRes.data,
    equityCurve: result.equityCurve,
    observedAnnualSharpe: result.sharpeRatio,
    trialAnnualSharpes: [
      ...benchmarks.map((b) => b.sharpeRatio),
      ...gridTrials,
    ],
    historicalVar95Pct: result.var95Pct,
    historicalCvar99Pct: result.cvar99Pct,
    trialsCount: benchmarks.length + gridTrials.length,
    tradeCount: result.tradeCount,
  });
  const regimes = computeRegimeAttribution(result.equityCurve, capitalUsd);

  const observed = [poolRes, ohlcvInitial, ohlcvRes];
  const now = Date.now();
  const stale = observed.some(r => r.stale || now >= (r.expiresAt ?? Infinity));
  const fetchedAt = Math.min(...observed.map(r => r.fetchedAt));
  if (stale) telemetry?.recordCacheState({ stale });
  return {
    mode: 'single',
    pool: poolRes.data,
    singleMeta,
    ...singleMeta.actual,
    ohlcvBars: ohlcvRes.data,
    result,
    benchmarks,
    walkForward,
    sensitivity,
    statistics,
    regimes,
    cached: observed.every(r => r.cached) && singleMeta.fallback !== 'daily-unavailable',
    stale, fetchedAt,
    ageSeconds: Math.max(0, Math.floor((now - fetchedAt) / 1000), ...observed.map(r => r.ageSeconds)),
  };
}

export async function runBacktestService(
  input: BacktestQueryInput,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<SingleBacktestResponse | BasketBacktestResponse> {
  const q = normalizeBacktestQuery(input);
  return q.mode === 'basket'
    ? runBasketCohortMode(q, telemetry)
    : runSinglePoolMode(q, telemetry, signal);
}
