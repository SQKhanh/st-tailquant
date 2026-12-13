'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CashAndCarryScanResult } from '@/domain/execution/carry-scanner';
import type { CrossDexDislocationRow } from '@/domain/execution/cross-dex';
import type {
  DerivativesDivergenceReport,
  ExecutionDepthMatrixResult,
  ExecutionPacingSummary,
  ExitLadderRow,
  SlippageTierPoint,
  TokenizedStockRow,
  TradeFlowSummary,
} from '@/domain/execution/types';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import {
  downloadDeskAuditBundle,
  notifyDeskSynced,
  useDeskCommandListener,
} from '@/features/shared/deskCommands';
import {
  readClientTabCache,
  safeFetchJson,
  writeClientTabCache,
} from '@/features/shared/fetchClient';

export interface ExecutionApiResponse {
  mint: string;
  symbol: string;
  poolAddress: string;
  referencePriceUsd: number;
  baselineJupiterPriceUsd: number;
  crossVenueBasisBps: number;
  orderUsd: number;
  direction: 'buy' | 'sell';
  curve: SlippageTierPoint[];
  twapRecommendation: {
    optimalSlices: number;
    recommendedSliceUsd: number;
    recommendedSliceSlippageBps: number | null;
    exceedsTargetBps: boolean;
    estimatedSavedUsd: number | null;
    unroutable?: boolean;
  };
  exitLadder: ExitLadderRow[];
  pacing: ExecutionPacingSummary;
  tradeFlow: TradeFlowSummary;
  derivatives: DerivativesDivergenceReport | null;
  tokenizedStocks: TokenizedStockRow[];
  dislocations?: CrossDexDislocationRow[];
  error?: string;
}

export function useExecutionState(params: {
  initialMint?: string | null;
  initialPool?: string | null;
  initialOrderUsd?: number | null;
  initialDirection?: 'buy' | 'sell' | null;
}) {
  const safeInitMint =
    params.initialMint && isValidBase58(params.initialMint)
      ? params.initialMint
      : PRESET_TOKENS[0].mint;
  const matchedPreset = PRESET_TOKENS.find((t) => t.mint === safeInitMint);
  const safeInitPool =
    params.initialPool && isValidBase58(params.initialPool)
      ? params.initialPool
      : matchedPreset?.defaultPool ?? '';
  const safeInitOrder =
    params.initialOrderUsd && Number.isFinite(params.initialOrderUsd) && params.initialOrderUsd >= 100
      ? Math.min(5_000_000, Math.round(params.initialOrderUsd))
      : 25_000;

  const [selectedMint, setSelectedMint] = useState(safeInitMint);
  const [selectedPool, setSelectedPool] = useState(safeInitPool);
  const [customMint, setCustomMint] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [orderUsd, setOrderUsd] = useState(safeInitOrder);
  const [customOrderInput, setCustomOrderInput] = useState(String(safeInitOrder));
  const [orderWarning, setOrderWarning] = useState<string | null>(null);
  const [direction, setDirection] = useState<'buy' | 'sell'>(params.initialDirection || 'buy');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExecutionApiResponse | null>(null);

  const [matrixLoading, setMatrixLoading] = useState(true);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<ExecutionDepthMatrixResult | null>(null);
  const [carryScan, setCarryScan] = useState<CashAndCarryScanResult | null>(null);
  const [refreshEpoch, setRefreshEpoch] = useState(0);

  const execSeq = useRef(0);
  const matrixSeq = useRef(0);
  const loadExecution = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const seq = ++execSeq.current;
      setData(null);
      setLoading(true);
      setError(null);
      try {
        const qp = new URLSearchParams({
          mint: selectedMint,
          orderUsd: String(orderUsd),
          direction,
        });
        if (selectedPool) qp.set('pool', selectedPool);
        const queryStr = qp.toString();
        const cacheKey = `exec:${queryStr}`;
        if (!bypassCache) {
          const cached = readClientTabCache<ExecutionApiResponse>(cacheKey);
          if (cached) {
            setData(cached);
            notifyDeskSynced();
            setLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<ExecutionApiResponse>(`/api/execution?${queryStr}`, { signal });
        if (signal?.aborted || seq !== execSeq.current) return;
        writeClientTabCache(cacheKey, json);
        setData(json);
        notifyDeskSynced();
      } catch (e) {
        if (!signal?.aborted && seq === execSeq.current) {
          setData(null);
          setError(e instanceof Error ? e.message : 'Execution audit failed');
        }
      } finally {
        if (!signal?.aborted && seq === execSeq.current) setLoading(false);
      }
    },
    [selectedMint, selectedPool, orderUsd, direction]
  );

  const loadMatrix = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const seq = ++matrixSeq.current;
      setMatrix(null);
      setMatrixLoading(true);
      setMatrixError(null);
      try {
        const cacheKey = `matrix:${orderUsd}:${direction}`;
        if (!bypassCache) {
          const cached = readClientTabCache<ExecutionDepthMatrixResult>(cacheKey);
          if (cached) {
            setMatrix(cached);
            setMatrixLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<{ matrix?: ExecutionDepthMatrixResult }>(
          `/api/execution/matrix?sizeUsd=${orderUsd}&direction=${direction}`,
          { signal }
        );
        if (signal?.aborted || seq !== matrixSeq.current) return;
        if (json.matrix) {
          writeClientTabCache(cacheKey, json.matrix);
          setMatrix(json.matrix);
        }
      } catch (e) {
        if (!signal?.aborted && seq === matrixSeq.current) {
          setMatrix(null);
          setMatrixError(e instanceof Error ? e.message : 'Depth matrix fetch failed');
        }
      } finally {
        if (!signal?.aborted && seq === matrixSeq.current) setMatrixLoading(false);
      }
    },
    [orderUsd, direction]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => void loadExecution(ctrl.signal), 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadExecution]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => void loadMatrix(ctrl.signal), 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadMatrix]);

  const refreshAll = useCallback(() => {
    void loadExecution(undefined, true);
    void loadMatrix(undefined, true);
    setRefreshEpoch((e) => e + 1);
  }, [loadExecution, loadMatrix]);

  const exportExecutionBundle = useCallback(() => {
    if (!data || loading || matrixLoading) return;
    downloadDeskAuditBundle({
      desk: 'execution',
      filenameSlug: `${data?.symbol || 'SOL'}-${orderUsd}`,
      permalinkState: {
        tab: 'execution',
        mint: selectedMint,
        pool: selectedPool || undefined,
        sizeUsd: orderUsd,
        dir: direction,
      },
      inputs: { mint: selectedMint, pool: selectedPool || null, orderUsd, direction },
      outputs: { execution: data, matrix, cashAndCarry: carryScan },
    });
  }, [loading, matrixLoading, data, matrix, carryScan, selectedMint, selectedPool, orderUsd, direction]);

  useDeskCommandListener('execution', {
    onRefresh: refreshAll,
    onExport: exportExecutionBundle,
  });

  return {
    selectedMint, setSelectedMint,
    selectedPool, setSelectedPool,
    customMint, setCustomMint,
    inputWarning, setInputWarning,
    orderUsd, setOrderUsd,
    customOrderInput, setCustomOrderInput,
    orderWarning, setOrderWarning,
    direction, setDirection,
    loading, error, data,
    matrixLoading, matrixError, matrix,
    refreshEpoch, setCarryScan,
    loadMatrix, refreshAll, exportExecutionBundle,
  };
}
