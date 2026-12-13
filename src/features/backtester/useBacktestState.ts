'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { classifyPoolSearchQuery, isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { notifyDeskSynced, useDeskCommandListener } from '@/features/shared/deskCommands';
import {
  readClientTabCache,
  safeFetchJson,
  writeClientTabCache,
} from '@/features/shared/fetchClient';
import {
  exportBacktestBundleFile,
  exportBacktestCsvFile,
  exportBacktestJsonFile,
  type BacktestApiResponse,
} from './backtestExport';

export type { BacktestApiResponse };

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

  const [customPools, setCustomPools] = useState<string[]>(p?.customPools ?? []);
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

  const requestId = useRef(0);
  const runFetch = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const id = ++requestId.current;
      setLoading(true);
      setData(null);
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
        if (!bypassCache) {
          const cached = readClientTabCache<BacktestApiResponse>(cacheKey);
          if (cached) {
            setData(cached);
            notifyDeskSynced();
            setLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<BacktestApiResponse>(`/api/backtest?${queryStr}`, { signal });
        if (signal?.aborted || id !== requestId.current) return;
        if (!json.stale && !json.basket?.cohortMeta?.partial) writeClientTabCache(cacheKey, json);
        setData(json);
        notifyDeskSynced();
      } catch (err) {
        if (signal?.aborted || id !== requestId.current) return;
        setData(null);
        setError(err instanceof Error ? err.message : 'Backtest request failed');
      } finally {
        if (!signal?.aborted && id === requestId.current) setLoading(false);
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
    requestId.current++;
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
    if (customPools.length >= 6 && !customPools.includes(trimmed)) {
      setCustomNote('Remove a pool before adding another. Limit of six.');
      return;
    }
    if (!customPools.includes(trimmed)) {
      setCustomPools((prev) => [trimmed, ...prev].slice(0, 6));
    }
    setCustomInput('');
    setCustomNote(null);
  };

  const handleExportCsv = () => exportBacktestCsvFile(mode, strategy, data);
  const handleExportJson = () => exportBacktestJsonFile(mode, strategy, data);
  const handleExportBundle = useCallback(
    () =>
      !loading && data && exportBacktestBundleFile({
        mode,
        poolAddress,
        strategy,
        timeframe: mode === 'basket' ? 'day' : timeframe,
        executionTiming,
        capital,
        feeBps,
        stopLossPct,
        stressMultiplier,
        data,
      }),
    [mode, poolAddress, strategy, timeframe, executionTiming, capital, feeBps, stopLossPct, stressMultiplier, data, loading]
  );

  useDeskCommandListener('backtester', {
    onRefresh: () => void runFetch(undefined, true),
    onExport: handleExportBundle,
  });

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
    handleExportBundle,
  };
}
