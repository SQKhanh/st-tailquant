'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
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
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { CorrelationMatrixPanel } from './CorrelationMatrixPanel';
import { CrossDexDislocationPanel } from './CrossDexDislocationPanel';
import { DepthMatrixPanel } from './DepthMatrixPanel';
import { ExecutionControlsBar } from './ExecutionControlsBar';
import { ExitLadderPanel } from './ExitLadderPanel';
import { PerpsAndFlowPanel } from './PerpsAndFlowPanel';
import { RwaMonitorTable } from './RwaMonitorTable';
import {
  readClientTabCache,
  safeFetchJson,
  writeClientTabCache,
} from '@/features/shared/fetchClient';

interface ExecutionApiResponse {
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
    recommendedSliceSlippageBps: number;
    exceedsTargetBps: boolean;
    estimatedSavedUsd: number;
  };
  exitLadder: ExitLadderRow[];
  pacing: ExecutionPacingSummary;
  tradeFlow: TradeFlowSummary;
  derivatives: DerivativesDivergenceReport | null;
  tokenizedStocks: TokenizedStockRow[];
  dislocations?: CrossDexDislocationRow[];
  error?: string;
}

export function ExecutionTab({
  initialMint,
  initialPool,
  initialOrderUsd,
  initialDirection,
  isActive = true,
  onJumpToBacktest,
}: {
  initialMint?: string | null;
  initialPool?: string | null;
  initialOrderUsd?: number | null;
  initialDirection?: 'buy' | 'sell' | null;
  isActive?: boolean;
  onJumpToBacktest?: (pool: string) => void;
}) {
  const safeInitMint = initialMint && isValidBase58(initialMint) ? initialMint : PRESET_TOKENS[0].mint;
  const matchedPreset = PRESET_TOKENS.find((t) => t.mint === safeInitMint);
  const safeInitPool =
    initialPool && isValidBase58(initialPool) ? initialPool : matchedPreset?.defaultPool ?? '';
  const safeInitOrder =
    initialOrderUsd && Number.isFinite(initialOrderUsd) && initialOrderUsd >= 100
      ? Math.min(5_000_000, Math.round(initialOrderUsd))
      : 25_000;

  const [selectedMint, setSelectedMint] = useState(safeInitMint);
  const [selectedPool, setSelectedPool] = useState(safeInitPool);
  const [customMint, setCustomMint] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [orderUsd, setOrderUsd] = useState(safeInitOrder);
  const [customOrderInput, setCustomOrderInput] = useState(String(safeInitOrder));
  const [orderWarning, setOrderWarning] = useState<string | null>(null);
  const [direction, setDirection] = useState<'buy' | 'sell'>(initialDirection || 'buy');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExecutionApiResponse | null>(null);

  const [matrixLoading, setMatrixLoading] = useState(true);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<ExecutionDepthMatrixResult | null>(null);

  const loadExecution = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          mint: selectedMint,
          orderUsd: String(orderUsd),
          direction,
        });
        if (selectedPool) params.set('pool', selectedPool);
        const queryStr = params.toString();
        const cacheKey = `exec:${queryStr}`;
        const cached = readClientTabCache<ExecutionApiResponse>(cacheKey);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }
        const json = await safeFetchJson<ExecutionApiResponse>(`/api/execution?${queryStr}`, { signal });
        writeClientTabCache(cacheKey, json);
        setData(json);
      } catch (e) {
        if (!signal?.aborted) {
          setData(null);
          setError(e instanceof Error ? e.message : 'Execution audit failed');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [selectedMint, selectedPool, orderUsd, direction]
  );

  const loadMatrix = useCallback(
    async (signal?: AbortSignal) => {
      setMatrixLoading(true);
      setMatrixError(null);
      try {
        const cacheKey = `matrix:${orderUsd}:${direction}`;
        const cached = readClientTabCache<ExecutionDepthMatrixResult>(cacheKey);
        if (cached) {
          setMatrix(cached);
          setMatrixLoading(false);
          return;
        }
        const json = await safeFetchJson<{ matrix?: ExecutionDepthMatrixResult }>(
          `/api/execution/matrix?sizeUsd=${orderUsd}&direction=${direction}`,
          { signal }
        );
        if (json.matrix) {
          writeClientTabCache(cacheKey, json.matrix);
          setMatrix(json.matrix);
        }
      } catch (e) {
        if (!signal?.aborted) {
          setMatrix(null);
          setMatrixError(e instanceof Error ? e.message : 'Depth matrix fetch failed');
        }
      } finally {
        if (!signal?.aborted) setMatrixLoading(false);
      }
    },
    [orderUsd, direction]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void loadExecution(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadExecution]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void loadMatrix(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadMatrix]);

  const tierMax = data?.curve?.find((p) => p.orderUsd === orderUsd) || data?.curve?.[data.curve.length - 1];

  return (
    <div className="min-w-0 space-y-4">
      <ExecutionControlsBar
        selectedMint={selectedMint}
        customMint={customMint}
        setCustomMint={setCustomMint}
        setSelectedMint={setSelectedMint}
        setSelectedPool={setSelectedPool}
        inputWarning={inputWarning}
        setInputWarning={setInputWarning}
        customOrderInput={customOrderInput}
        setCustomOrderInput={setCustomOrderInput}
        orderWarning={orderWarning}
        setOrderWarning={setOrderWarning}
        setOrderUsd={setOrderUsd}
        direction={direction}
        onToggleDirection={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
        loading={loading}
        onRefresh={() => void loadExecution()}
        isActive={isActive}
        permalinkState={{
          tab: 'execution',
          mint: selectedMint,
          pool: selectedPool || undefined,
          sizeUsd: orderUsd,
          dir: direction,
        }}
      />

      {error && <ErrorBanner message={error} onRetry={() => void loadExecution()} />}

      <DepthMatrixPanel
        matrix={matrix}
        direction={direction}
        activeMint={selectedMint}
        loading={matrixLoading}
        error={matrixError}
        onRetry={() => void loadMatrix()}
        onSelectRow={(m, p) => {
          setSelectedMint(m);
          setCustomMint(m);
          setSelectedPool(p);
        }}
      />

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <MetricCard
              label={`CoinGecko Ref (${data.symbol})`}
              value={fmtPrice(data.referencePriceUsd)}
              sub={`Jup $100: ${fmtPrice(data.baselineJupiterPriceUsd)} (${data.crossVenueBasisBps >= 0 ? '+' : ''}${data.crossVenueBasisBps.toFixed(1)} bps)`}
              tone="cyan"
            />
            <MetricCard
              label={`${fmtUsd(orderUsd, true)} Single Impact`}
              value={
                tierMax && !tierMax.error && !tierMax.unroutable && tierMax.slippageBps !== null
                  ? `${fmtNum(tierMax.slippageBps, 1)} bps`
                  : 'Unroutable'
              }
              sub={
                tierMax?.unroutable || tierMax?.slippageBps === null
                  ? tierMax?.errorReason || 'No Jupiter route at size'
                  : `Hidden cost ${fmtUsd(tierMax?.hiddenCostUsd ?? 0)}`
              }
              tone={
                tierMax?.unroutable || tierMax?.slippageBps === null || (tierMax?.slippageBps ?? 0) > 25
                  ? 'rose'
                  : 'emerald'
              }
            />
            <MetricCard
              label="Optimal TWAP Split"
              value={`${data.twapRecommendation.optimalSlices} ${data.twapRecommendation.optimalSlices === 1 ? 'clip' : 'clips'}`}
              sub={`${fmtUsd(data.twapRecommendation.recommendedSliceUsd)} per clip (~${fmtNum(data.twapRecommendation.recommendedSliceSlippageBps, 1)} bps est.)`}
              tone={data.twapRecommendation.exceedsTargetBps ? 'rose' : 'amber'}
            />
            <MetricCard
              label="Est. Savings vs 1× Clip"
              value={fmtUsd(data.twapRecommendation.estimatedSavedUsd)}
              sub={`Pacing σ(1h) ${data.pacing.hourlyVolPct.toFixed(2)}%`}
              tone="emerald"
            />
          </div>

          <ExitLadderPanel
            curve={data.curve}
            exitLadder={data.exitLadder}
            pacing={data.pacing}
            optimalSlices={data.twapRecommendation.optimalSlices}
            orderUsd={orderUsd}
            direction={direction}
          />
          <PerpsAndFlowPanel derivatives={data.derivatives} tradeFlow={data.tradeFlow} symbol={data.symbol} />
          <CrossDexDislocationPanel rows={data.dislocations || []} symbol={data.symbol} />
          <CorrelationMatrixPanel />
          <RwaMonitorTable rows={data.tokenizedStocks} onJumpToBacktest={onJumpToBacktest} />
        </>
      )}
      {!data && <CorrelationMatrixPanel />}
    </div>
  );
}
