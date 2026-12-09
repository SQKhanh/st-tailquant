'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowLeftRight, ArrowRight, Building2, Layers, Radio, Split } from 'lucide-react';
import { ExecutionFrontierChart, SlippageCurveChart } from '@/components/QuantCharts';
import { QuantTooltip } from '@/components/QuantTooltip';
import type { ExecutionPacingSummary, ExitLadderRow } from '@/lib/execution';
import { formatDurationHours } from '@/lib/execution';
import { fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/lib/format';
import { PRESET_TOKENS } from '@/lib/presets';
import { getUsEquitySessionStatus } from '@/lib/rwa-session';
import type {
  DerivativesDivergenceReport,
  ExecutionDepthMatrixResult,
  SlippageTierPoint,
  TokenizedStockRow,
  TradeFlowSummary,
} from '@/lib/types';

interface ExecutionApiResponse {
  mint: string;
  symbol: string;
  poolAddress: string;
  poolName: string;
  poolReserveUsd: number;
  direction: 'buy' | 'sell';
  referencePriceUsd: number;
  referenceSource?: string;
  referenceFetchedAtMs?: number;
  baselineJupiterPriceUsd: number;
  crossVenueBasisBps: number;
  slippageCurve: SlippageTierPoint[];
  twapRecommendation: {
    optimalSlices: number;
    recommendedSliceUsd: number;
    estimatedSavedUsd: number;
  };
  exitLadder?: ExitLadderRow[];
  executionPacing?: ExecutionPacingSummary;
  tradeFlow: TradeFlowSummary;
  derivatives?: DerivativesDivergenceReport;
  tokenizedStocks: TokenizedStockRow[];
  provenance?: { sources: string[]; cached: boolean; ageSeconds: number };
  error?: string;
}

export function ExecutionTab({
  selectedMintOverride,
  selectedPoolOverride,
  onJumpToBacktest,
}: {
  selectedMintOverride?: string | null;
  selectedPoolOverride?: string | null;
  onJumpToBacktest?: (poolAddress: string) => void;
}) {
  const [selectedMint, setSelectedMint] = useState(
    selectedMintOverride || PRESET_TOKENS[0].mint
  );
  const [selectedPool, setSelectedPool] = useState(
    selectedPoolOverride || PRESET_TOKENS[0].defaultPool
  );
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy');
  const [customOrderInput, setCustomOrderInput] = useState('');
  const [customOrderUsd, setCustomOrderUsd] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExecutionApiResponse | null>(null);
  const [loadedAtMs, setLoadedAtMs] = useState<number>(0);

  const [matrixSizeUsd, setMatrixSizeUsd] = useState<10000 | 25000 | 100000>(25000);
  const [matrixLoading, setMatrixLoading] = useState(true);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrixData, setMatrixData] = useState<ExecutionDepthMatrixResult | null>(null);

  useEffect(() => {
    if (selectedMintOverride && selectedPoolOverride) {
      const t = setTimeout(() => {
        setSelectedMint(selectedMintOverride);
        setSelectedPool(selectedPoolOverride);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [selectedMintOverride, selectedPoolOverride]);

  const loadExecution = useCallback(
    async (isActive: () => boolean = () => true) => {
      try {
        const qs = new URLSearchParams({
          mint: selectedMint,
          pool: selectedPool,
          direction,
        });
        if (customOrderUsd >= 10) {
          qs.set('customOrderUsd', String(customOrderUsd));
        }
        const res = await fetch(`/api/execution?${qs.toString()}`);
        const json = (await res.json()) as ExecutionApiResponse;
        if (!isActive()) return;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
        setLoadedAtMs(Date.now());
        setError(null);
      } catch (e) {
        if (isActive()) {
          setError(e instanceof Error ? e.message : 'Execution audit failed');
        }
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [selectedMint, selectedPool, direction, customOrderUsd]
  );

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void loadExecution(() => active);
    }, 100);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [loadExecution]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      if (!active) return;
      setMatrixLoading(true);
      try {
        const res = await fetch(
          `/api/execution/matrix?sizeUsd=${matrixSizeUsd}&direction=${direction}`
        );
        const json = (await res.json()) as {
          matrix?: ExecutionDepthMatrixResult;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || json.error || !json.matrix) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        setMatrixData(json.matrix);
        setMatrixError(null);
      } catch (e) {
        if (active) {
          setMatrixError(e instanceof Error ? e.message : 'Matrix audit failed');
        }
      } finally {
        if (active) setMatrixLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [matrixSizeUsd, direction]);

  const deriv = data?.derivatives;
  const equitySession = getUsEquitySessionStatus(loadedAtMs > 0 ? new Date(loadedAtMs) : undefined);
  const dataAgeSec =
    data?.referenceFetchedAtMs && loadedAtMs > 0
      ? Math.max(0, Math.round((loadedAtMs - data.referenceFetchedAtMs) / 1000))
      : data?.provenance?.ageSeconds ?? 0;
  const derivBadgeColor =
    deriv?.regime === 'CROWDED_LONG'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      : deriv?.regime === 'CROWDED_SHORT'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
        : deriv?.regime === 'BASIS_DISLOCATION'
          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Audit Asset:
          </span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => {
                setSelectedMint(t.mint);
                setSelectedPool(t.defaultPool);
              }}
              className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                selectedMint === t.mint
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:text-slate-200'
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
              const val = Number(customOrderInput);
              if (Number.isFinite(val) && val >= 10) setCustomOrderUsd(val);
            }}
            className="flex items-center gap-1"
          >
            <input
              type="number"
              min={10}
              max={500000}
              value={customOrderInput}
              onChange={(e) => setCustomOrderInput(e.target.value)}
              placeholder="Custom USD"
              className="w-36 rounded-md border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 font-mono-num text-xs text-slate-200 placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="rounded-md border border-slate-700 bg-[#172033] px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/50"
            >
              Stress Size
            </button>
          </form>

          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#172033] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            {direction === 'buy' ? 'Buy with USDC' : 'Sell into USDC'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadExecution();
            }}
            disabled={loading}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? 'Auditing...' : 'Refresh Quotes'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <SlippageCurveChart tiers={data.slippageCurve} />
            </div>

            <div className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                    <Split className="h-3.5 w-3.5" />
                    Optimal TWAP Execution
                    <QuantTooltip
                      label="Optimal TWAP & Cross-Venue Basis"
                      summary="Uses the exact same Jupiter size-impact interpolator as Exit Ladder. Cross-Venue Basis tracks Jupiter $100 fill vs CoinGecko Spot separately so venue spread never fakes size impact."
                      formula="Savings = Cost(1×Order) − Cost(N×Order/N)"
                    />
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-300">
                    Jup $100: {fmtPrice(data.baselineJupiterPriceUsd)}
                  </span>
                </div>

                {/* Transparent Cross-Venue Basis Strip */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#090d16] px-2.5 py-1.5 font-mono-num text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                    <span>Cross-Venue Basis vs CG ({fmtPrice(data.referencePriceUsd)})</span>
                    <QuantTooltip
                      label="Cross-Venue Basis"
                      summary="Difference between Jupiter $100 quote effective price and CoinGecko spot (fresh /simple/price for SOL; aggregated DEX spot for altcoins)."
                      formula="(Jup_$100 − CG_Spot) / CG_Spot × 10,000"
                    />
                    <span className="whitespace-nowrap rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-400">
                      Updated {dataAgeSec}s ago
                    </span>
                  </div>
                  <span
                    className={`shrink-0 ${
                      Math.abs(data.crossVenueBasisBps) > 40 ? 'text-amber-400' : 'text-cyan-300'
                    }`}
                  >
                    {data.crossVenueBasisBps > 0 ? '+' : ''}
                    {data.crossVenueBasisBps.toFixed(1)} bps
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">
                      TWAP Split (
                      {fmtUsd(
                        data.slippageCurve[data.slippageCurve.length - 1]?.orderUsd || 25_000,
                        true
                      )}
                      )
                    </div>
                    <div className="mt-0.5 font-mono-num text-lg font-semibold text-emerald-400">
                      {data.twapRecommendation.optimalSlices}{' '}
                      {data.twapRecommendation.optimalSlices === 1 ? 'clip' : 'clips'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">
                      Size-Impact Saved
                    </div>
                    <div className="mt-0.5 font-mono-num text-lg font-semibold text-cyan-400">
                      {fmtUsd(data.twapRecommendation.estimatedSavedUsd)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left font-mono-num text-[11px]">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-1.5">Size</th>
                      <th className="py-1.5 text-right">Impact bps</th>
                      <th className="py-1.5 text-right">Cost $</th>
                      <th className="py-1.5 text-right font-sans">Route</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data.slippageCurve.map((t) => (
                      <tr key={t.orderUsd}>
                        <td className="py-1.5 text-slate-200">{fmtUsd(t.orderUsd, true)}</td>
                        <td
                          className={`py-1.5 text-right ${
                            t.slippageBps > 50
                              ? 'text-rose-400'
                              : t.slippageBps > 25
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {t.error ? 'ERR' : `${t.slippageBps.toFixed(1)}`}
                        </td>
                        <td className="py-1.5 text-right text-amber-300">
                          {t.error ? '—' : fmtUsd(t.hiddenCostUsd)}
                        </td>
                        <td className="py-1.5 text-right font-sans text-slate-400">
                          {t.routeLabels.slice(0, 2).join(', ') || 'Jupiter'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Stairwell + Almgren-Chriss Exit Ladder Liquidation Simulator */}
          {data.exitLadder && data.exitLadder.length > 0 && (
            <div
              data-tour="execution-ladder"
              className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Per-Step Jupiter Exit Ladder &amp; Almgren-Chriss Drift Lab
                  <QuantTooltip
                    label="Per-Step Exit Ladder & Drift Cone"
                    summary="Queries real Jupiter v1 quotes at each child clip size (1x, 4x, 10x, 25x) and weighs deterministic slippage savings against 90% Almgren-Chriss price-drift risk and trailing CoinGecko hourly replay."
                    formula="Drift_90% = 1.645 × σ_1h × √(τ / 3)"
                  />
                </h3>
                {data.executionPacing && (
                  <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
                    <span className="text-slate-400">
                      Vol Pacing ({fmtUsd(data.executionPacing.avgDailyVolumeUsd, true)}/d):
                    </span>
                    {data.executionPacing.participationPacing.map((p) => (
                      <span
                        key={p.capPct}
                        className="rounded border border-slate-700 bg-[#0b101b] px-1.5 py-0.5 text-[10px] text-cyan-300"
                      >
                        {p.capPct}% cap → {p.durationLabel}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.exitLadder.map((row) => {
                  const isRecommended =
                    row.clips === data.twapRecommendation.optimalSlices && row.clips > 1;
                  return (
                    <div
                      key={row.clips}
                      className={`flex flex-col justify-between rounded-lg border p-3 ${
                        isRecommended
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-slate-800 bg-[#0b101b]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-200">
                          <span className="truncate">{row.label}</span>
                          <span className="shrink-0 font-mono-num text-amber-400">
                            {row.estimatedSlippageBps.toFixed(1)} bps
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-baseline justify-between font-mono-num text-xs">
                          <span className="text-rose-400">
                            Cost: {fmtUsd(row.totalSlippageCostUsd)}
                          </span>
                          <span className="text-emerald-400">
                            {row.savingsVsSingleClipUsd > 0
                              ? `Saves ${fmtUsd(row.savingsVsSingleClipUsd)}`
                              : 'Baseline 1-shot'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 space-y-1 border-t border-slate-800/80 pt-2 font-mono-num text-[10px]">
                        <div className="flex items-center justify-between text-slate-400">
                          <span>Window: {formatDurationHours(row.scheduleDurationHours)}</span>
                          <span className="text-cyan-300">
                            {row.almgrenDrift90Usd > 0
                              ? `90% Drift ±${fmtUsd(row.almgrenDrift90Usd, true)}`
                              : 'Zero Wait Risk'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span
                            className={
                              row.hasLiveJupiterQuote ? 'text-emerald-300' : 'text-slate-400'
                            }
                          >
                            {row.hasLiveJupiterQuote
                              ? `Live Jup (${row.routeLabels[0] || 'AMM'})`
                              : 'Interpolated'}
                          </span>
                          <span className="text-slate-300">
                            {row.historicalReplayWinRatePct !== null
                              ? `Replay ${row.historicalReplayWinRatePct.toFixed(0)}% win (${row.historicalReplaySampleCount}w)`
                              : 'Instant Baseline'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <ExecutionFrontierChart
                rows={data.exitLadder}
                hourlyVolPct={data.executionPacing?.hourlyVolPct ?? 1.2}
              />
            </div>
          )}

          {/* Multi-Asset Execution Depth Matrix (v6.0 Cross-Asset Comparison) */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Multi-Asset Execution Depth Matrix (SOL · WIF · BONK · JUP · NVDAx)
                </h3>
                <QuantTooltip
                  label="Cross-Asset Institutional Fillability Matrix"
                  summary="Queries live Jupiter v1 routes at uniform notional across Solana blue-chips, memecoins, and tokenized equities paired with CoinGecko 1h OHLCV realized volatility and Almgren-Chriss drift."
                  formula="Rank = lowest 1-Clip Impact bps (tie-break: lowest TWAP impact bps, deepest TVL)"
                />
                {matrixData && (
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                    #1 {matrixData.bestSymbol} · Dispersion {matrixData.dispersionBps.toFixed(1)} bps
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-slate-400">
                  Notional ({direction.toUpperCase()}):
                </span>
                {([10000, 25000, 100000] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setMatrixSizeUsd(sz)}
                    className={`rounded border px-2 py-0.5 font-mono-num text-[11px] font-semibold transition ${
                      matrixSizeUsd === sz
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-[#0b101b] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ${sz / 1000}K
                  </button>
                ))}
              </div>
            </div>

            {matrixError && (
              <div className="mb-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {matrixError}
              </div>
            )}

            {matrixLoading && !matrixData ? (
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-4 font-mono-num text-xs text-slate-400">
                Querying live Jupiter Swap v1 depth curves &amp; CoinGecko 1h OHLCV across 5 Solana markets...
              </div>
            ) : (
              matrixData && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Rank</th>
                        <th className="py-2 pr-3">Asset</th>
                        <th className="py-2 pr-3 text-right">Pool TVL</th>
                        <th className="py-2 pr-3 text-right">1-Clip Impact</th>
                        <th className="py-2 pr-3 text-right">Optimal TWAP</th>
                        <th className="py-2 pr-3 text-right">1h Vol</th>
                        <th className="py-2 pr-3 text-right">90% Drift</th>
                        <th className="py-2 pr-3 text-right">Venue Basis</th>
                        <th className="py-2 text-right">Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono-num">
                      {matrixData.rows.map((row) => (
                        <tr
                          key={row.mint}
                          className={`hover:bg-slate-800/30 ${
                            row.mint === selectedMint ? 'bg-emerald-500/[0.06]' : ''
                          }`}
                        >
                          <td className="py-2 pr-3">
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                row.rank === 1
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                  : row.fillabilityTier === 'THIN_TAIL'
                                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                                    : 'border-slate-700 bg-slate-800/70 text-slate-300'
                              }`}
                            >
                              #{row.rank}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-sans">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-white">{row.symbol}</span>
                              {row.isRwa && (
                                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono-num text-[9px] text-cyan-300">
                                  RWA
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap text-slate-300">
                            {row.reserveUsd > 0 ? fmtUsd(row.reserveUsd, true) : '—'}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right whitespace-nowrap font-semibold ${
                              row.singleClipImpactBps <= 15
                                ? 'text-emerald-400'
                                : row.singleClipImpactBps <= 75
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {row.singleClipImpactBps.toFixed(1)} bps{' '}
                            <span className="text-[10px] font-normal text-slate-400">
                              (-{fmtUsd(row.singleClipCostUsd)})
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap text-slate-200">
                            {row.optimalSlices}×{' '}
                            <span className="text-[10px] text-emerald-400">
                              {row.savingsUsd > 0.5 ? `saves ${fmtUsd(row.savingsUsd)}` : '1-clip ok'}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap text-slate-300">
                            {row.hourlyVolPct.toFixed(2)}%
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap text-amber-300">
                            {row.almgrenDrift90Usd > 0 ? `±${fmtUsd(row.almgrenDrift90Usd)}` : '$0.00'}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right whitespace-nowrap ${
                              Math.abs(row.crossVenueBasisBps) > 40 ? 'text-amber-400' : 'text-cyan-300'
                            }`}
                          >
                            {row.crossVenueBasisBps > 0 ? '+' : ''}
                            {row.crossVenueBasisBps.toFixed(1)} bps
                          </td>
                          <td className="py-2 text-right font-sans">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMint(row.mint);
                                setSelectedPool(row.poolAddress);
                                if (typeof window !== 'undefined') {
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }
                              }}
                              className="rounded border border-slate-700 bg-[#0b101b] px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:border-emerald-500/50"
                            >
                              Load Curve
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>

          {/* Global Perp Funding & Solana DEX Spot-Basis Monitor */}
          {deriv && deriv.venueCount > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Radio className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Perpetual Funding, OI &amp; Solana DEX Spot-Basis ({deriv.baseSymbol}
                    {deriv.isSolanaBenchmark && deriv.requestedSymbol
                      ? ` Benchmark — ${deriv.requestedSymbol} not in Top-100 Global OI`
                      : ''}
                    )
                  </h3>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${derivBadgeColor}`}
                  >
                    {deriv.regime}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  Source: CoinGecko <code className="text-slate-300">/derivatives</code> vs Solana DEX Spot ({fmtPrice(deriv.solanaDexSpotUsd)})
                </span>
              </div>

              <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Total Open Interest</div>
                  <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                    {fmtUsd(deriv.totalOpenInterestUsd, true)}
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500">
                    Across {deriv.venueCount} perpetual venues
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">OI-Weighted Funding (8h)</div>
                  <div
                    className={`mt-0.5 font-mono-num text-base font-semibold ${
                      deriv.oiWeightedFundingPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {deriv.oiWeightedFundingPct.toFixed(4)}%
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500">
                    Annualized: {fmtPct(deriv.annualizedFundingPct)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Perp vs Solana DEX Basis</div>
                  <div
                    className={`mt-0.5 font-mono-num text-base font-semibold ${
                      Math.abs(deriv.avgDexBasisBps) > 30 ? 'text-amber-400' : 'text-cyan-400'
                    }`}
                  >
                    {deriv.avgDexBasisBps.toFixed(1)} bps
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500">
                    OI-weighted mark vs onchain spot
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">24h Perp Volume</div>
                  <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                    {fmtUsd(deriv.totalVolume24hUsd, true)}
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500">
                    Global CEX/Perp liquidity
                  </div>
                </div>
              </div>

              <div className="max-h-48 overflow-x-auto overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#111827] text-[11px] uppercase text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-1.5 pr-3">Venue</th>
                      <th className="py-1.5 pr-3">Contract</th>
                      <th className="py-1.5 pr-3 text-right">Perp Mark</th>
                      <th className="py-1.5 pr-3 text-right">DEX Spread</th>
                      <th className="py-1.5 pr-3 text-right">8h Funding</th>
                      <th className="py-1.5 pr-3 text-right">Ann. Yield</th>
                      <th className="py-1.5 text-right">Open Interest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono-num text-[11px]">
                    {deriv.tickers.slice(0, 8).map((tk) => (
                      <tr key={`${tk.market}-${tk.symbol}`} className="hover:bg-slate-800/30">
                        <td className="py-1.5 pr-3 font-sans text-slate-200">{tk.market}</td>
                        <td className="py-1.5 pr-3 text-slate-400">{tk.symbol}</td>
                        <td className="py-1.5 pr-3 text-right text-slate-200">
                          {fmtPrice(tk.markPriceUsd)}
                        </td>
                        <td
                          className={`py-1.5 pr-3 text-right ${
                            Math.abs(tk.dexSpreadBps) > 30 ? 'text-amber-400' : 'text-cyan-300'
                          }`}
                        >
                          {tk.dexSpreadBps.toFixed(1)} bps
                        </td>
                        <td
                          className={`py-1.5 pr-3 text-right ${
                            tk.fundingRatePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {tk.fundingRatePct.toFixed(4)}%
                        </td>
                        <td className="py-1.5 pr-3 text-right text-slate-300">
                          {fmtPct(tk.annualizedFundingPct)}
                        </td>
                        <td className="py-1.5 text-right text-slate-300">
                          {fmtUsd(tk.openInterestUsd, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 300-Trade Live Microstructure Flow */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                Live {data.tradeFlow.totalTrades}-Trade Microstructure Flow ({data.poolName})
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: CoinGecko <code className="text-slate-300">/pools/{shortAddr(data.poolAddress)}/trades</code>
              </span>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-6">
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>Order Flow Imbalance</span>
                  <QuantTooltip
                    label="Order Flow Imbalance (OFI)"
                    summary="Net buy minus sell dollar volume normalized by total sampled pool volume."
                    formula="OFI = (BuyVol − SellVol) / TotalVol ∈ [−100%, +100%]"
                  />
                </div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-semibold ${
                    data.tradeFlow.orderFlowImbalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {(data.tradeFlow.orderFlowImbalance * 100).toFixed(1)}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  {data.tradeFlow.buyCount}B / {data.tradeFlow.sellCount}S
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Sample Volume</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                  {fmtUsd(data.tradeFlow.totalVolumeUsd, true)}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  Buy {fmtUsd(data.tradeFlow.buyVolumeUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>VWAP Spread</span>
                  <QuantTooltip
                    label="Buy vs Sell VWAP Spread"
                    summary="Effective bid-ask execution spread measured from volume-weighted buyer vs seller fill prices."
                    formula="(Buy_VWAP − Sell_VWAP) / Mid × 10,000"
                  />
                </div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-amber-400">
                  {data.tradeFlow.vwapSpreadBps.toFixed(1)} bps
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Buy vs Sell VWAP</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Median / P95 Print</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                  {fmtUsd(data.tradeFlow.medianTradeUsd, true)}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  P95 {fmtUsd(data.tradeFlow.p95TradeUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>Whale Flow (&gt;$5K)</span>
                  <QuantTooltip
                    label="Whale Share of Volume"
                    summary="Share of sampled trade flow coming from prints >= $5,000 USD."
                  />
                </div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-cyan-400">
                  {data.tradeFlow.whaleSharePct.toFixed(1)}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Share of sampled vol</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Anomalous Prints</div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-semibold ${
                    data.tradeFlow.anomalousCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {data.tradeFlow.anomalousCount}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Flagged by CoinGecko</div>
              </div>
            </div>

            <div className="max-h-44 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left font-mono-num text-[11px]">
                <thead className="sticky top-0 bg-[#111827] text-slate-400">
                  <tr className="border-b border-slate-800">
                    <th className="py-1.5 pr-3">Time UTC</th>
                    <th className="py-1.5 pr-3">Side</th>
                    <th className="py-1.5 pr-3 text-right">Notional</th>
                    <th className="py-1.5 pr-3 text-right">Fill Price</th>
                    <th className="py-1.5 text-right">Maker / Taker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.tradeFlow.recentPrints.slice(0, 15).map((p) => (
                    <tr key={p.txHash} className="hover:bg-slate-800/30">
                      <td className="py-1 pr-3 text-slate-400">{p.timestamp.slice(11, 19)}</td>
                      <td
                        className={`py-1 pr-3 font-semibold uppercase ${
                          p.kind === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {p.kind}
                      </td>
                      <td className="py-1 pr-3 text-right text-slate-200">
                        {fmtUsd(p.volumeUsd)}
                      </td>
                      <td className="py-1 pr-3 text-right text-slate-300">
                        {fmtPrice(p.priceUsd)}
                      </td>
                      <td className="py-1 text-right text-slate-500">{shortAddr(p.trader)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tokenized Stocks & RWA Board */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Building2 className="h-3.5 w-3.5 text-cyan-400" />
                  Tokenized Stocks &amp; RWA Liquidity Monitor (Cross-Checked on Solana)
                  <QuantTooltip
                    label="Solana RWA Arbitrage Premium & US Market Session"
                    summary="Compares live Solana DEX prices for bridged xStocks against CoinGecko global RWA spot and tracks NYSE/Nasdaq hours (weekend/after-hours divergence raises snap-back risk)."
                    formula="Premium_bps = (Solana_DEX − Global_Spot) / Global_Spot × 10,000"
                  />
                </h3>
                <span
                  title={equitySession.riskNote}
                  className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                    equitySession.badgeTone === 'emerald'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : equitySession.badgeTone === 'cyan'
                        ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                        : equitySession.badgeTone === 'rose'
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  US Session: {equitySession.label} ({equitySession.etTimeFormatted})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onJumpToBacktest && (
                  <button
                    type="button"
                    onClick={() => onJumpToBacktest('49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6')}
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                  >
                    Backtest NVDAx/USDC <ArrowRight className="h-3 w-3" />
                  </button>
                )}
                <span className="text-[11px] text-slate-400">
                  Source: CoinGecko <code className="text-slate-300">/coins/markets?category=tokenized-stock</code> + <code className="text-slate-300">/simple/token_price</code>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3 text-right">Global Spot</th>
                    <th className="py-2 pr-3 text-right">Solana DEX Price</th>
                    <th className="py-2 pr-3 text-right">Premium / Disc</th>
                    <th className="py-2 pr-3 text-right">24h Change</th>
                    <th className="py-2 pr-3 text-right">Market Cap</th>
                    <th className="py-2 text-right">24h Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-num">
                  {data.tokenizedStocks.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-sans">
                        <span className="font-semibold text-slate-200">{row.symbol}</span>{' '}
                        <span className="text-[11px] text-slate-400">{row.name}</span>
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-200">
                        {fmtPrice(row.priceUsd)}
                      </td>
                      <td className="py-2 pr-3 text-right text-cyan-300">
                        {row.solanaOnchainPriceUsd ? fmtPrice(row.solanaOnchainPriceUsd) : '—'}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right ${
                          row.premiumBps === undefined
                            ? 'text-slate-500'
                            : Math.abs(row.premiumBps) > 40
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {row.premiumBps !== undefined
                          ? `${row.premiumBps > 0 ? '+' : ''}${row.premiumBps.toFixed(1)} bps`
                          : row.solanaMint
                            ? 'No DEX pool'
                            : 'Off-chain / EVM'}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right ${
                          row.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtPct(row.change24hPct)}
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-300">
                        {fmtUsd(row.marketCapUsd, true)}
                      </td>
                      <td className="py-2 text-right text-slate-300">
                        {fmtUsd(row.volume24hUsd, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
