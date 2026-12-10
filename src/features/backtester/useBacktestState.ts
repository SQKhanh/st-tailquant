'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  RegimeAttributionRow,
  StrategyValidationStatistics,
} from '@/domain/backtest/statistics';
import type {
  BacktestResult,
  BacktestStrategyId,
  BasketBacktestResult,
  ParameterSensitivitySummary,
  StrategyBenchmarkRow,
  WalkForwardValidationReport,
} from '@/domain/backtest/types';
import {
  buildBacktestTradesCsv,
  buildCohortSummaryCsv,
} from '@/domain/export/serializers';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { classifyPoolSearchQuery, isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import {
  readClientTabCache,
  safeFetchJson,
  writeClientTabCache,
} from '@/features/shared/fetchClient';

export interface BacktestApiResponse {
  mode: 'single' | 'basket';
  pool?: SolanaPoolSummary;
  timeframe: string;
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

export function useBacktestState(
  selectedPoolOverride?: string | null,
  initialPermalink?: TailQuantPermalinkState | null
) {
  const validOverride =
    selectedPoolOverride && isValidBase58(selectedPoolOverride)
      ? selectedPoolOverride
      : initialPermalink?.tab === 'backtester' && initialPermalink.pool
        ? initialPermalink.pool
        : null;
  const p = initialPermalink?.tab === 'backtester' ? initialPermalink : null;
  const [mode, setMode] = useState<'single' | 'basket'>(
    validOverride ? 'single' : p?.mode ?? 'basket'
  );
  const [poolAddress, setPoolAddress] = useState(validOverride || PRESET_POOLS[0].address);
  const [strategy, setStrategy] = useState<BacktestStrategyId>(p?.strategy ?? 'ema_breakout');
  const [timeframe, setTimeframe] = useState<'hour' | '4h' | 'day' | 'minute'>(
    p?.timeframe ?? 'hour'
  );
  const [capital, setCapital] = useState(p?.cap ?? 10_000);
  const [feeBps, setFeeBps] = useState(p?.fee ?? 25);
  const [stopLossPct, setStopLossPct] = useState(p?.sl ?? 8);
  const [stressMultiplier, setStressMultiplier] = useState(p?.mult ?? 1);
  const [executionTiming, setExecutionTiming] = useState<'close' | 'next_open'>(
    p?.timing ?? 'close'
  );

  const [customPools, setCustomPools] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState('');
  const [customNote, setCustomNote] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SolanaPoolSummary[]>([]);
  const searchCtrlRef = useRef<AbortController | null>(null);
  const searchSeqRef = useRef(0);
  const [searching, setSearching] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<BacktestApiResponse | null>(null);

  const runFetch = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          mode,
          strategy,
          capital: String(capital),
          feeBps: String(feeBps),
          stopLossPct: String(stopLossPct),
          slippageMult: String(stressMultiplier),
          executionTiming,
        });
        if (mode === 'single') {
          params.set('pool', poolAddress);
          if (timeframe === '4h') {
            params.set('timeframe', 'hour');
            params.set('aggregate', '4');
          } else if (timeframe === 'minute') {
            params.set('timeframe', 'minute');
            params.set('aggregate', '15');
          } else {
            params.set('timeframe', timeframe);
          }
        } else if (customPools.length > 0) {
          params.set('customPools', customPools.join(','));
        }

        const queryStr = params.toString();
        const cacheKey = `backtest:${queryStr}`;
        const cached = readClientTabCache<BacktestApiResponse>(cacheKey);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }
        const json = await safeFetchJson<BacktestApiResponse>(`/api/backtest?${queryStr}`, { signal });
        writeClientTabCache(cacheKey, json);
        setData(json);
      } catch (err) {
        if (signal?.aborted) return;
        setData(null);
        setError(err instanceof Error ? err.message : 'Backtest request failed');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [
      mode,
      poolAddress,
      strategy,
      timeframe,
      capital,
      feeBps,
      stopLossPct,
      stressMultiplier,
      executionTiming,
      customPools,
    ]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void runFetch(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [runFetch]);

  useEffect(() => () => searchCtrlRef.current?.abort(), []);

  const handleSearch = async () => {
    const classified = classifyPoolSearchQuery(searchQuery);
    searchCtrlRef.current?.abort();
    const seq = ++searchSeqRef.current;

    if (classified.kind === 'empty') {
      setSearching(false);
      setSearchResults([]);
      setCustomNote(null);
      return;
    }
    if (classified.kind === 'malformed_address') {
      setSearching(false);
      setCustomNote(classified.warning || 'Invalid pool query');
      return;
    }
    if (classified.kind === 'base58_pool') {
      setSearching(false);
      setMode('single');
      setPoolAddress(classified.cleaned);
      setCustomNote(null);
      setSearchResults([]);
      return;
    }

    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setSearching(true);
    setCustomNote(null);
    try {
      const json = await safeFetchJson<{ pools?: SolanaPoolSummary[]; warning?: string }>(
        `/api/pools?q=${encodeURIComponent(classified.cleaned)}`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted || seq !== searchSeqRef.current) return;
      if (json.warning) setCustomNote(json.warning);
      setSearchResults(json.pools || []);
    } catch (err) {
      if (ctrl.signal.aborted || seq !== searchSeqRef.current) return;
      setSearchResults([]);
      setCustomNote(err instanceof Error ? err.message : 'Pool search request failed.');
    } finally {
      if (!ctrl.signal.aborted && seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  };

  const addCustomCohortPool = () => {
    const trimmed = customInput.trim();
    if (!isValidBase58(trimmed)) {
      setCustomNote('Invalid Solana pool address — requires valid 32–44 char Base58.');
      return;
    }
    if (!customPools.includes(trimmed)) {
      setCustomPools((prev) => [trimmed, ...prev].slice(0, 6));
    }
    setCustomInput('');
    setCustomNote(null);
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (mode === 'basket' && data?.basket) {
      downloadFile(
        buildCohortSummaryCsv(data.basket, strategy, data.timeframe),
        `tailquant-cohort-${strategy}.csv`,
        'text/csv'
      );
      return;
    }
    if (data?.result) {
      downloadFile(
        buildBacktestTradesCsv(data.result.trades),
        `tailquant-${data.result.strategy}-${data.result.poolAddress.slice(0, 6)}.csv`,
        'text/csv'
      );
    }
  };

  const handleExportJson = () => {
    if (mode === 'single' && data?.result) {
      downloadFile(
        JSON.stringify(data.result, null, 2),
        `tailquant-${data.result.strategy}-${data.result.poolAddress.slice(0, 6)}.json`,
        'application/json'
      );
      return;
    }
    if (mode === 'basket' && data?.basket) {
      downloadFile(
        JSON.stringify(data.basket, null, 2),
        `tailquant-cohort-${strategy}.json`,
        'application/json'
      );
    }
  };

  return {
    mode,
    setMode,
    poolAddress,
    setPoolAddress,
    strategy,
    setStrategy,
    timeframe,
    setTimeframe,
    capital,
    setCapital,
    feeBps,
    setFeeBps,
    stopLossPct,
    setStopLossPct,
    stressMultiplier,
    setStressMultiplier,
    executionTiming,
    setExecutionTiming,
    customPools,
    setCustomPools,
    customInput,
    setCustomInput,
    customNote,
    setCustomNote,
    searchQuery,
    setSearchQuery,
    searchResults,
    setSearchResults,
    searching,
    loading,
    error,
    data,
    runFetch,
    handleSearch,
    addCustomCohortPool,
    handleExportCsv,
    handleExportJson,
  };
}
