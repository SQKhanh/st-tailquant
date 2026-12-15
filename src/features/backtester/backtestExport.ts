import type {
  RegimeAttributionRow,
  StrategyValidationStatistics,
} from '@/domain/backtest/statistics';
import type {
  BacktestResult,
  BacktestStrategyId,
  BasketBacktestResult,
  ParameterSensitivitySummary,
  SingleRunMeta,
  StrategyBenchmarkRow,
  WalkForwardValidationReport,
} from '@/domain/backtest/types';
import {
  buildBacktestTradesCsv,
  buildCohortSummaryCsv,
} from '@/domain/export/serializers';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import { downloadDeskAuditBundle } from '@/features/shared/deskCommands';

export interface BacktestApiResponse {
  mode: 'single' | 'basket';
  pool?: SolanaPoolSummary;
  timeframe: string;
  aggregate?: number;
  limit?: number;
  singleMeta?: SingleRunMeta;
  ohlcvBars?: OhlcvBar[];
  fetchedAt?: number;
  result?: BacktestResult;
  benchmarks?: StrategyBenchmarkRow[];
  walkForward?: WalkForwardValidationReport;
  sensitivity?: ParameterSensitivitySummary;
  statistics?: StrategyValidationStatistics;
  regimes?: RegimeAttributionRow[];
  basket?: BasketBacktestResult;
  customPoolsRejected?: string[];
  cached?: boolean;
  stale?: boolean;
  ageSeconds?: number;
  error?: string;
}

function downloadTextBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportBacktestCsvFile(
  mode: 'single' | 'basket',
  strategy: BacktestApiResponse['result'] extends { strategy: infer S } ? S : string,
  data: BacktestApiResponse | null
) {
  if (mode === 'basket' && data?.basket) {
    downloadTextBlob(
      buildCohortSummaryCsv(data.basket, strategy, data.timeframe),
      `tailquant-cohort-${strategy}.csv`,
      'text/csv'
    );
    return;
  }
  if (data?.result) {
    downloadTextBlob(
      buildBacktestTradesCsv(data.result.trades, data.singleMeta, data.stale),
      `tailquant-${data.result.strategy}-${data.result.poolAddress.slice(0, 6)}.csv`,
      'text/csv'
    );
  }
}

export function exportBacktestJsonFile(
  mode: 'single' | 'basket',
  strategy: string,
  data: BacktestApiResponse | null
) {
  if (mode === 'single' && data?.result) {
    downloadTextBlob(
      JSON.stringify({
        ...data.result, statistics: data.statistics, walkForward: data.walkForward, sensitivity: data.sensitivity,
        singleMeta: data.singleMeta, fetchedAt: data.fetchedAt, stale: data.stale,
      }, null, 2),
      `tailquant-${data.result.strategy}-${data.result.poolAddress.slice(0, 6)}.json`,
      'application/json'
    );
    return;
  }
  if (mode === 'basket' && data?.basket) {
    downloadTextBlob(
      JSON.stringify(data.basket, null, 2),
      `tailquant-cohort-${strategy}.json`,
      'application/json'
    );
  }
}

export function exportBacktestBundleFile(params: {
  mode: 'single' | 'basket';
  poolAddress: string;
  strategy: BacktestStrategyId;
  timeframe: 'hour' | '4h' | 'day' | 'minute';
  executionTiming: 'close' | 'next_open';
  capital: number;
  feeBps: number;
  stopLossPct: number;
  stressMultiplier: number;
  data: BacktestApiResponse | null;
}) {
  downloadDeskAuditBundle({
    desk: 'backtester',
    filenameSlug:
      params.mode === 'single'
        ? `${params.strategy}-${params.poolAddress.slice(0, 6)}`
        : `cohort-${params.strategy}`,
    permalinkState: {
      tab: 'backtester',
      customPools: params.data?.basket?.cohortMeta?.customCandidates,
      mode: params.mode,
      pool: params.mode === 'single' ? params.poolAddress : undefined,
      strategy: params.strategy,
      timeframe: params.timeframe,
      timing: params.executionTiming,
      cap: params.capital,
      fee: params.feeBps,
      sl: params.stopLossPct,
      mult: params.stressMultiplier,
    },
    inputs: {
      mode: params.mode,
      poolAddress: params.poolAddress,
      strategy: params.strategy,
      timeframe: params.timeframe,
      capital: params.capital,
      feeBps: params.feeBps,
      stopLossPct: params.stopLossPct,
      stressMultiplier: params.stressMultiplier,
      executionTiming: params.executionTiming,
    },
    outputs: params.data,
  });
}
