'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import { draftFields, matchesRun, normalizeTrackRecord, normalizeValidation, type NumericDraft } from './backtestRequest';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { classifyPoolSearchQuery, isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { notifyDeskSynced, useDeskCommandListener } from '@/features/shared/deskCommands';
import {
  clearClientTabCache,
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
  initialPermalink?: TailQuantPermalinkState | null,
  ready = true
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
  const [draft, setDraft] = useState<NumericDraft>({
    capital: String(p?.cap ?? 10_000), fee: String(p?.fee ?? 25), stop: String(p?.sl ?? 8),
  });
  const fields = draftFields(draft);
  const invalid = fields.find(f => f.warning)?.warning;
  const capital = Number(draft.capital);
  const feeBps = Number(draft.fee);
  const stopLossPct = Number(draft.stop);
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

  const queryStr = useMemo(() => {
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
    return params.toString();
  }, [mode, poolAddress, strategy, timeframe, capital, feeBps, stopLossPct, stressMultiplier, executionTiming, customPools]);

  const [fetching, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<{ key: string; data: BacktestApiResponse } | null>(null);
  // Parameter edits take effect immediately. Never export or pin a previous
  // response under new settings during the request debounce.
  const data = !invalid && response?.key === queryStr ? response.data : null;
  const loading = !invalid && (fetching || (!data && !error));

  const requestId = useRef(0);
  const hasRequested = useRef(false);
  const runFetch = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      if (invalid || !ready) return;
      hasRequested.current = true;
      const id = ++requestId.current;
      setLoading(true);
      setResponse(null);
      setError(null);
      try {
        const cacheKey = `backtest:${queryStr}`;
        // Sync supersedes the previous run immediately. If it fails or returns
        // uncached partial data, re-entry must not resurrect a healthy result.
        if (bypassCache) clearClientTabCache(cacheKey);
        else {
          const cached = readClientTabCache<BacktestApiResponse>(cacheKey);
          if (cached) {
            setResponse({ key: queryStr, data: cached });
            notifyDeskSynced();
            setLoading(false);
            return;
          }
        }
        const raw = await safeFetchJson<BacktestApiResponse>(`/api/backtest?${queryStr}`, { signal });
        const json = normalizeValidation(normalizeTrackRecord(raw));
        if (signal?.aborted || id !== requestId.current) return;
        if (!matchesRun(queryStr, json)) {
          throw new Error('Response did not match your settings. No result was saved. Please retry.');
        }
        if (!json.stale && !json.basket?.cohortMeta?.partial && json.singleMeta?.fallback !== 'daily-unavailable') {
          writeClientTabCache(cacheKey, json);
        }
        setResponse({ key: queryStr, data: json });
        notifyDeskSynced();
      } catch (err) {
        if (signal?.aborted || id !== requestId.current) return;
        setResponse(null);
        setError(err instanceof Error ? err.message : 'Backtest request failed');
      } finally {
        if (!signal?.aborted && id === requestId.current) setLoading(false);
      }
    },
    [queryStr, invalid, ready]
  );

  useEffect(() => {
    const generation = requestId;
    const scheduled = ++generation.current;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      // An explicit refresh during the debounce already requested this run.
      if (scheduled === generation.current) void runFetch(ctrl.signal);
    }, hasRequested.current ? 60 : 0);
    return () => {
      // Manual syncs have no effect signal. Invalidate those continuations too.
      generation.current++;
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
    fields,
    invalid,
    onEdit: (key: keyof NumericDraft, raw: string) => setDraft(prev => ({ ...prev, [key]: raw })),
    feeBps,
    stopLossPct,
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
