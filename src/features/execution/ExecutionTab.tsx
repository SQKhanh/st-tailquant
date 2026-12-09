'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, RefreshCw } from 'lucide-react';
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
import { parseBoundedNumber } from '@/domain/shared/validation-ui';
import { CorrelationMatrixPanel } from './CorrelationMatrixPanel';
import { CrossDexDislocationPanel } from './CrossDexDislocationPanel';
import { DepthMatrixPanel } from './DepthMatrixPanel';
import { ExitLadderPanel } from './ExitLadderPanel';
import { PerpsAndFlowPanel } from './PerpsAndFlowPanel';
import { RwaMonitorTable } from './RwaMonitorTable';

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
  onJumpToBacktest,
}: {
  initialMint?: string | null;
  initialPool?: string | null;
  initialOrderUsd?: number | null;
  initialDirection?: 'buy' | 'sell' | null;
  onJumpToBacktest?: (pool: string) => void;
}) {
  const safeInitMint = initialMint && isValidBase58(initialMint) ? initialMint : PRESET_TOKENS[0].mint;
  const matchedPreset = PRESET_TOKENS.find((t) => t.mint === safeInitMint);
  const safeInitPool =
    initialPool && isValidBase58(initialPool) ? initialPool : matchedPreset?.defaultPool ?? '';
  const safeInitOrder =
    initialOrderUsd && Number.isFinite(initialOrderUsd) && initialOrderUsd >= 1000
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
        const res = await fetch(`/api/execution?${params.toString()}`, { signal });
        const json = (await res.json()) as ExecutionApiResponse;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
      } catch (e) {
        if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Execution audit failed');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [selectedMint, selectedPool, orderUsd, direction]
  );

  const loadMatrix = useCallback(
    async (signal?: AbortSignal) => {
      setMatrixLoading(true);
      try {
        const res = await fetch(`/api/execution/matrix?sizeUsd=${orderUsd}&direction=${direction}`, { signal });
        const json = (await res.json()) as { matrix?: ExecutionDepthMatrixResult };
        if (res.ok && json.matrix) setMatrix(json.matrix);
      } catch {
        // Ignore expected request abort or soft matrix failure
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
      void loadMatrix(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadExecution, loadMatrix]);

  const tierMax = data?.curve?.find((p) => p.orderUsd === orderUsd && !p.error) || data?.curve?.[data.curve.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">Audit Asset:</span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => {
                setInputWarning(null);
                setSelectedMint(t.mint);
                setSelectedPool(t.defaultPool);
              }}
              className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-medium sm:min-h-0 ${
                selectedMint === t.mint
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isValidBase58(customMint)) {
                setInputWarning('Invalid Solana Base58 mint address.');
                return;
              }
              setInputWarning(null);
              setSelectedMint(customMint.trim());
              setSelectedPool('');
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Custom SPL mint..."
              className="min-h-[44px] w-36 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 placeholder:text-slate-500 sm:min-h-0"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-md border border-tq-border bg-tq-elevated px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/50 sm:min-h-0"
            >
              Mint
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = parseBoundedNumber(customOrderInput, 1000, 5_000_000, 'Stress Size', '$');
              setOrderWarning(v.warning);
              if (v.valid) setOrderUsd(v.clampedValue);
            }}
            className="flex items-center gap-1"
          >
            <input
              type="number"
              min={1000}
              max={5000000}
              aria-invalid={Boolean(orderWarning)}
              value={customOrderInput}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomOrderInput(raw);
                const v = parseBoundedNumber(raw, 1000, 5_000_000, 'Stress Size', '$');
                setOrderWarning(v.warning);
              }}
              className={`min-h-[44px] w-28 rounded-md border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 sm:min-h-0 ${
                orderWarning ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
              }`}
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-md border border-tq-border bg-tq-elevated px-2.5 py-1.5 text-xs text-emerald-300 hover:border-emerald-500/50 sm:min-h-0"
            >
              Stress Size
            </button>
          </form>

          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-tq-border bg-tq-elevated px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 sm:min-h-0"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            {direction === 'buy' ? 'Buy with USDC' : 'Sell into USDC'}
          </button>

          <button
            type="button"
            onClick={() => void loadExecution()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 sm:min-h-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Audit
          </button>
        </div>
      </div>

      {(inputWarning || orderWarning) && (
        <div role="alert" className="rounded border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300">
          {[inputWarning, orderWarning].filter(Boolean).join(' · ')}
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => void loadExecution()} />}

      <DepthMatrixPanel
        matrix={matrix}
        direction={direction}
        activeMint={selectedMint}
        loading={matrixLoading}
        onSelectRow={(m, p) => {
          setSelectedMint(m);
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
              value={tierMax && !tierMax.error ? `${fmtNum(tierMax.slippageBps, 1)} bps` : '—'}
              sub={`Hidden cost ${fmtUsd(tierMax?.hiddenCostUsd ?? 0)}`}
              tone={(tierMax?.slippageBps ?? 0) > 25 ? 'rose' : 'emerald'}
            />
            <MetricCard
              label="Optimal TWAP Split"
              value={`${data.twapRecommendation.optimalSlices} ${data.twapRecommendation.optimalSlices === 1 ? 'clip' : 'clips'}`}
              sub={`${fmtUsd(data.twapRecommendation.recommendedSliceUsd)} per clip (<25 bps)`}
              tone="amber"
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
