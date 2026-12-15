'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  safeFetchJson,
} from '@/features/shared/fetchClient';
import { useCarryScan } from './useCarryScan';

export interface ExecutionApiResponse {
  stale?: boolean;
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

  const [fetching, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setData] = useState<ExecutionApiResponse | null>(null);

  const [fetchingMatrix, setMatrixLoading] = useState(true);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [depth, setMatrix] = useState<ExecutionDepthMatrixResult | null>(null);
  const [refreshEpoch, setRefreshEpoch] = useState(0);

  // During the debounce window, never export a previous quote under new controls.
  const data = loaded?.mint === selectedMint && loaded.orderUsd === orderUsd &&
    loaded.direction === direction && (!selectedPool || loaded.poolAddress === selectedPool) ? loaded : null;
  const carry = useCarryScan(data, refreshEpoch);
  const matrix = depth?.orderSizeUsd === orderUsd && depth.direction === direction ? depth : null;
  const loading = fetching || (!data && !error);
  const matrixLoading = fetchingMatrix || (!matrix && !matrixError);

  const execSeq = useRef(0);
  const matrixSeq = useRef(0);
  const loadExecution = useCallback(
    async (signal?: AbortSignal) => {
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
        const json = await safeFetchJson<ExecutionApiResponse>(`/api/execution?${queryStr}`, { signal });
        if (signal?.aborted || seq !== execSeq.current) return;
        if (json.stale || json.mint !== selectedMint || json.orderUsd !== orderUsd ||
            json.direction !== direction || (selectedPool && json.poolAddress !== selectedPool)) {
          throw new Error('No current quote for the selected order.');
        }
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
    async (signal?: AbortSignal) => {
      const seq = ++matrixSeq.current;
      setMatrix(null);
      setMatrixLoading(true);
      setMatrixError(null);
      try {
        const json = await safeFetchJson<{ matrix?: ExecutionDepthMatrixResult; stale?: boolean }>(
          `/api/execution/matrix?sizeUsd=${orderUsd}&direction=${direction}`,
          { signal }
        );
        if (signal?.aborted || seq !== matrixSeq.current) return;
        if (json.stale || json.matrix?.orderSizeUsd !== orderUsd || json.matrix.direction !== direction) {
          throw new Error('No current matrix for the selected order.');
        }
        setMatrix(json.matrix);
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
    void loadExecution();
    void loadMatrix();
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
      outputs: { execution: data, matrix, cashAndCarry: carry.scan },
    });
  }, [loading, matrixLoading, data, matrix, carry.scan, selectedMint, selectedPool, orderUsd, direction]);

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
    carry,
    loadMatrix, refreshAll, exportExecutionBundle,
  };
}
