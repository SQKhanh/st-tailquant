'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Download,
  Flame,
  Play,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  EquityDrawdownChart,
  PriceSignalsChart,
  type EquitySeriesPoint,
} from '@/components/QuantCharts';
import { QuantTooltip } from '@/components/QuantTooltip';
import { fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/lib/format';
import { PRESET_POOLS } from '@/lib/presets';
import type {
  BacktestResult,
  BacktestStrategyId,
  BasketBacktestResult,
  SolanaPoolSummary,
  StrategyBenchmarkRow,
} from '@/lib/types';

interface BacktestApiResponse {
  mode: 'single' | 'basket';
  timeframe: string;
  pool?: SolanaPoolSummary;
  result?: BacktestResult;
  benchmarks?: StrategyBenchmarkRow[];
  basket?: BasketBacktestResult;
  provenance?: {
    source: string;
    endpoints: string[];
    cached: boolean;
    ageSeconds: number;
  };
  error?: string;
}

export function BacktesterTab({
  discoveryPools,
  selectedPoolOverride,
  onJumpToLp,
  onJumpToExecution,
}: {
  discoveryPools: { trending: SolanaPoolSummary[]; newPools: SolanaPoolSummary[] };
  selectedPoolOverride?: string | null;
  onJumpToLp?: (mint: string, pool: string) => void;
  onJumpToExecution?: (mint: string, pool: string) => void;
}) {
  const [mode, setMode] = useState<'single' | 'basket'>('single');
  const [poolAddress, setPoolAddress] = useState<string>(
    selectedPoolOverride || PRESET_POOLS[0].address
  );
  const [strategy, setStrategy] = useState<BacktestStrategyId>('ema_breakout');
  const [timeframe, setTimeframe] = useState<'day' | 'hour' | 'minute'>('hour');
  const [capitalUsd, setCapitalUsd] = useState<number>(10_000);
  const [positionPct, setPositionPct] = useState<number>(60);
  const [feeBps, setFeeBps] = useState<number>(10);
  const [stopLossPct, setStopLossPct] = useState<number>(8);
  const [stressMultiplier, setStressMultiplier] = useState<number>(1);

  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<SolanaPoolSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<BacktestApiResponse | null>(null);

  useEffect(() => {
    if (selectedPoolOverride) {
      const t = setTimeout(() => {
        setMode('single');
        setPoolAddress(selectedPoolOverride);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [selectedPoolOverride]);

  const runFetch = useCallback(
    async (isActive: () => boolean = () => true) => {
      try {
        const qs = new URLSearchParams({
          mode,
          pool: poolAddress,
          strategy,
          timeframe,
          capitalUsd: String(capitalUsd),
          positionPct: String(positionPct),
          feeBps: String(feeBps),
          stopLossPct: String(stopLossPct),
          stressMultiplier: String(stressMultiplier),
        });
        const res = await fetch(`/api/backtest?${qs.toString()}`);
        const json = (await res.json()) as BacktestApiResponse;
        if (!isActive()) return;
        if (!res.ok || json.error) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        setData(json);
        setError(null);
      } catch (e) {
        if (isActive()) {
          setError(e instanceof Error ? e.message : 'Backtest failed');
        }
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [
      mode,
      poolAddress,
      strategy,
      timeframe,
      capitalUsd,
      positionPct,
      feeBps,
      stopLossPct,
      stressMultiplier,
    ]
  );

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void runFetch(() => active);
    }, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [runFetch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQ.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/pools?q=${encodeURIComponent(searchQ.trim())}`);
      const j = (await res.json()) as { results?: SolanaPoolSummary[] };
      setSearchResults(j.results || []);
    } finally {
      setSearching(false);
    }
  };

  const exportCsv = () => {
    const trades =
      mode === 'single'
        ? data?.result?.trades || []
        : (data?.basket?.runs || []).flatMap((r) => r.result.trades);
    if (trades.length === 0) return;
    const headers = [
      'id',
      'poolName',
      'poolAddress',
      'entryIso',
      'exitIso',
      'entryPrice',
      'exitPrice',
      'sizeUsd',
      'grossPnlUsd',
      'feeUsd',
      'slippageUsd',
      'netPnlUsd',
      'netReturnPct',
      'exitReason',
      'barsHeld',
    ];
    const rows = trades.map((t) =>
      [
        t.id,
        `"${(t.poolName || '').replace(/"/g, '""')}"`,
        t.poolAddress || '',
        t.entryIso,
        t.exitIso,
        t.entryPrice,
        t.exitPrice,
        t.sizeUsd.toFixed(2),
        t.grossPnlUsd.toFixed(4),
        t.feeUsd.toFixed(4),
        t.slippageUsd.toFixed(4),
        t.netPnlUsd.toFixed(4),
        t.netReturnPct.toFixed(3),
        t.exitReason,
        t.barsHeld,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailquant-backtest-${mode}-${strategy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailquant-decision-log-${mode}-${strategy}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const single = data?.result;
  const basket = data?.basket;

  const chartData: EquitySeriesPoint[] =
    mode === 'single'
      ? (single?.equityCurve || []).map((pt) => ({
          label: pt.iso,
          grossEquity: pt.grossEquity,
          netEquity: pt.netEquity,
          drawdownPct: pt.drawdownPct,
        }))
      : (basket?.combinedEquityCurve || []).map((pt) => ({
          label: pt.iso || `Bar ${pt.index}`,
          grossEquity: pt.unbiasedGrossEquity,
          netEquity: pt.unbiasedNetEquity,
          survivorEquity: pt.survivorEquity,
          drawdownPct: pt.drawdownPct,
        }));

  const topTrending = discoveryPools.trending[0];
  const topNewLongTail = discoveryPools.newPools[0];

  return (
    <div className="space-y-4">
      {/* Control Strip */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'single'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'bg-[#172033] text-slate-400 hover:text-slate-200'
              }`}
            >
              Single Pool Backtest
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('basket');
                setTimeframe('day');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'basket'
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
                  : 'bg-[#172033] text-slate-400 hover:text-slate-200'
              }`}
            >
              Unbiased Cohort (Live + Dead)
            </button>

            <div className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0b101b] p-0.5">
              <span className="inline-flex items-center gap-1 px-2 text-[10px] font-semibold uppercase text-slate-400">
                <Flame className="h-3 w-3 text-amber-400" /> Slippage Stress:
              </span>
              {[1, 2, 3].map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => setStressMultiplier(mult)}
                  className={`rounded px-2 py-0.5 font-mono-num text-[11px] font-semibold transition ${
                    stressMultiplier === mult
                      ? mult === 1
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/25 text-rose-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mult}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#172033] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportJson}
              disabled={!data || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#172033] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Decision Log JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void runFetch();
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? 'Simulating...' : 'Run Backtest'}
            </button>
          </div>
        </div>

        {/* 1-Click Pool Presets */}
        {mode === 'single' && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              1-Click Pools:
            </span>
            {PRESET_POOLS.map((p) => (
              <button
                key={p.address}
                type="button"
                onClick={() => setPoolAddress(p.address)}
                className={`rounded border px-2.5 py-1 text-xs transition ${
                  poolAddress === p.address
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {p.pair} <span className="text-[10px] text-slate-500">({p.dex})</span>
              </button>
            ))}
            {topTrending && (
              <button
                type="button"
                onClick={() => setPoolAddress(topTrending.address)}
                className={`rounded border px-2.5 py-1 text-xs transition ${
                  poolAddress === topTrending.address
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-amber-500/30 bg-amber-500/5 text-amber-300 hover:bg-amber-500/15'
                }`}
              >
                Trending #1: {topTrending.name}
              </button>
            )}
            {topNewLongTail && (
              <button
                type="button"
                onClick={() => setPoolAddress(topNewLongTail.address)}
                className={`rounded border px-2.5 py-1 text-xs transition ${
                  poolAddress === topNewLongTail.address
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                    : 'border-rose-500/30 bg-rose-500/5 text-rose-300 hover:bg-rose-500/15'
                }`}
              >
                New Long-Tail: {topNewLongTail.name}
              </button>
            )}
          </div>
        )}

        {/* Strategy & Distinctly Labeled Parameters Grid */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-7">
          <div className="col-span-2 md:col-span-2">
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              Quantitative Rule
            </label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as BacktestStrategyId)}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="ema_breakout">EMA (9/21) Momentum Breakout</option>
              <option value="zscore_reversion">Rolling Z-Score (-1.35/+0.25) Mean Reversion</option>
              <option value="volume_regime">Volume Spike (1.5x) + Regime Filter</option>
            </select>
          </div>

          <div className="col-span-2 md:col-span-1">
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              OHLCV Horizon
            </label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as 'day' | 'hour' | 'minute')}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2 py-1.5 text-xs text-slate-200"
            >
              <option value="day">1d × 90 (90d)</option>
              <option value="hour">1h × 168 (7d)</option>
              <option value="minute">15m × 96 (24h)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              Capital ($)
            </label>
            <input
              type="number"
              value={capitalUsd}
              min={100}
              step={1000}
              onChange={(e) => setCapitalUsd(Number(e.target.value) || 10000)}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2 py-1.5 font-mono-num text-xs text-slate-200"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              Position (%)
            </label>
            <input
              type="number"
              value={positionPct}
              min={10}
              max={100}
              onChange={(e) => setPositionPct(Number(e.target.value) || 50)}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2 py-1.5 font-mono-num text-xs text-slate-200"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              Fee (bps) / Stop (%)
            </label>
            <div className="flex gap-1">
              <input
                type="number"
                aria-label="Swap fee in bps"
                value={feeBps}
                min={0}
                max={300}
                onChange={(e) => setFeeBps(Number(e.target.value) || 0)}
                className="w-1/2 rounded-md border border-slate-700 bg-[#0b101b] px-1.5 py-1.5 font-mono-num text-xs text-slate-200"
              />
              <input
                type="number"
                aria-label="Stop loss percentage"
                value={stopLossPct}
                min={1}
                max={50}
                onChange={(e) => setStopLossPct(Number(e.target.value) || 8)}
                className="w-1/2 rounded-md border border-slate-700 bg-[#0b101b] px-1.5 py-1.5 font-mono-num text-xs text-slate-200"
              />
            </div>
          </div>

          {mode === 'single' && (
            <form onSubmit={handleSearch} className="col-span-2 md:col-span-1">
              <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
                Search Pool
              </label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="BONK, NVDAx..."
                  className="w-full min-w-0 rounded-md border border-slate-700 bg-[#0b101b] px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600"
                />
                <button
                  type="submit"
                  disabled={searching}
                  aria-label="Search Solana pools"
                  className="rounded-md border border-slate-700 bg-[#172033] px-2 text-slate-300 hover:text-emerald-300"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>

        {searchResults.length > 0 && mode === 'single' && (
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-800 pt-2">
            <span className="text-[11px] text-slate-400">Search matches:</span>
            {searchResults.slice(0, 6).map((p) => (
              <button
                key={p.address}
                type="button"
                onClick={() => {
                  setPoolAddress(p.address);
                  setSearchResults([]);
                }}
                className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
              >
                {p.name} · {p.dex} · TVL {fmtUsd(p.reserveUsd, true)}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* KPI Metrics Row */}
      <div data-tour="backtester-kpi">
        {mode === 'single' && single && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <KpiCard
              label="Gross PnL (Pre-Cost)"
              value={fmtUsd(single.grossPnlUsd)}
              sub={fmtPct(single.grossReturnPct)}
              tone={single.grossPnlUsd >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                summary: 'Mark-to-market strategy gain before swap fees or AMM slippage.',
                formula: 'Gross_PnL = ∑ Size_k × (Exit_k / Entry_k − 1)',
              }}
            />
            <KpiCard
              label="Fee + Slippage Drag"
              value={`-${fmtUsd(single.totalCostDragUsd)}`}
              sub={`Fee ${fmtUsd(single.feeDragUsd)} · Slip ${fmtUsd(single.slippageDragUsd)} (${stressMultiplier}x)`}
              tone="amber"
              tooltip={{
                summary:
                  'Combined friction from pool swap fees and dynamic orderbook impact capped at 10% of pool TVL per trade.',
                formula: 'Slip_bps = min(2500, (2 + 10000 × Size/TVL) × Stress)',
              }}
            />
            <KpiCard
              label="Net PnL (Realized)"
              value={fmtUsd(single.netPnlUsd)}
              sub={`${fmtPct(single.netReturnPct)} vs HODL ${fmtPct(single.underlyingReturnPct)}`}
              tone={single.netPnlUsd >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                summary: 'True realized profit/loss after deducting every dollar of fee and slippage.',
                formula: 'Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag',
              }}
            />
            <KpiCard
              label="Max DD / 95% VaR"
              value={`-${single.maxDrawdownPct.toFixed(2)}%`}
              sub={`VaR -${single.var95Pct.toFixed(2)}% · CVaR -${single.cvar99Pct.toFixed(2)}%`}
              tone={single.maxDrawdownPct > 15 ? 'rose' : 'slate'}
              tooltip={{
                summary:
                  'Peak-to-trough equity loss, 95% Value-at-Risk (worst 5th percentile bar), and 99% Expected Shortfall (mean tail loss).',
                formula: 'CVaR = mean(worst 3% negative bar returns) ≥ VaR',
              }}
            />
            <KpiCard
              label="Sharpe / Sortino"
              value={fmtNum(single.sharpeRatio)}
              sub={`Sortino ${fmtNum(single.sortinoRatio)}`}
              tone={single.sharpeRatio >= 1 ? 'emerald' : 'slate'}
              tooltip={{
                summary:
                  'Annualized risk-adjusted return across all bars (Sharpe penalizes all volatility; Sortino penalizes only downside moves).',
                formula: 'Sharpe = (μ / σ) × √periods_yr | >1.0 Strong',
              }}
            />
            <KpiCard
              label="Win Rate / Trades"
              value={`${single.winRatePct.toFixed(1)}%`}
              sub={`${single.tradeCount} trades · PF ${fmtNum(single.profitFactor)}`}
              tone="slate"
              tooltip={{
                summary: 'Percentage of closed fills with positive Net PnL and Profit Factor.',
                formula: 'PF = ∑ Winning_Net_PnL / |∑ Losing_Net_PnL|',
              }}
            />
          </div>
        )}

        {mode === 'basket' && basket && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <KpiCard
              label="Unbiased Cohort Return"
              value={fmtPct(basket.unbiasedNetReturnPct)}
              sub={`Gross ${fmtPct(basket.unbiasedGrossReturnPct)} across ${basket.poolCount} live + dead assets`}
              tone={basket.unbiasedNetReturnPct >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                summary:
                  'Equal-weighted strategy return across surviving blue-chips, live trending pools, AND CoinGecko delisted/collapsed Solana tokens.',
                formula: 'Includes include_inactive_source=true & <$25K TVL',
              }}
            />
            <KpiCard
              label="Survivor-Only Illusion"
              value={fmtPct(basket.survivorOnlyNetReturnPct)}
              sub={`Across ${basket.survivorCount} surviving pools (ignoring ${basket.distressedCount} dead/collapsed)`}
              tone="amber"
              tooltip={{
                summary:
                  'What naive backtesters report when filtering only surviving high-liquidity pools and ignoring delisted crashes.',
                formula: 'Avg(Net_Return for SURVIVOR pools)',
              }}
            />
            <KpiCard
              label="Survivorship Bias Gap"
              value={fmtPct(basket.survivorshipBiasGapPct)}
              sub={`Asset B&H Gap ${fmtPct(basket.assetSurvivorshipGapPct)} (Surv ${fmtPct(basket.survivorAssetReturnPct)} vs All ${fmtPct(basket.unbiasedAssetReturnPct)})`}
              tone={basket.survivorshipBiasGapPct > 0 || basket.assetSurvivorshipGapPct > 0 ? 'rose' : 'amber'}
              tooltip={{
                summary:
                  'Return distortion between surviving pools and the full unbiased universe including CoinGecko delisted & collapsed tokens (shown for both Strategy & Buy-and-Hold).',
                formula: 'Gap = Survivor_Only_Return − Unbiased_Cohort_Return',
              }}
            />
            <KpiCard
              label="Dead & Collapsed Cohort"
              value={`${basket.distressedCount}/${basket.poolCount} (${basket.distressedRatePct.toFixed(0)}%)`}
              sub={
                basket.totalInactiveSolanaTracked
                  ? `${basket.deadDelistedCount} CG delisted · ${basket.totalInactiveSolanaTracked.toLocaleString()} inactive SOL tracked`
                  : `${basket.deadDelistedCount} delisted + collapsed pools`
              }
              tone="rose"
              tooltip={{
                summary:
                  'Share of tested universe composed of CoinGecko delisted tokens (status=inactive) and liquidity-collapsed pools (<$25K TVL or -35%+ crash).',
                formula: 'Source: CoinGecko /coins/list?status=inactive',
              }}
            />
            <KpiCard
              label="Total Basket Cost Drag"
              value={`-${fmtUsd(basket.totalCostDragUsd)}`}
              sub={`Fee ${fmtUsd(basket.totalFeeDragUsd)} · Slip ${fmtUsd(basket.totalSlippageDragUsd)}`}
              tone="amber"
              tooltip={{
                summary: 'Aggregate swap fee and liquidity-impact drag across all basket fills.',
                formula: 'Order capped ≤ 10% of each pool TVL',
              }}
            />
          </div>
        )}
      </div>

      {/* Synchronized Price + Entry/Exit Signals Chart (Single Mode) */}
      {mode === 'single' && single && (
        <PriceSignalsChart
          equityCurve={single.equityCurve}
          trades={single.trades}
          poolName={single.poolName}
        />
      )}

      {/* Equity & Underwater Drawdown Chart */}
      <EquityDrawdownChart data={chartData} mode={mode} />

      {/* 3-Strategy Side-by-Side Matrix (Single Pool Mode) */}
      {mode === 'single' && data?.benchmarks && data.benchmarks.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              All-3-Strategy Side-by-Side Benchmark (Same Cost &amp; {stressMultiplier}x Stress Model)
            </h3>
            {data.pool && (
              <div className="flex flex-wrap items-center gap-2">
                {onJumpToLp && data.pool.baseMint && (
                  <button
                    type="button"
                    onClick={() => onJumpToLp(data.pool!.baseMint, data.pool!.address)}
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                  >
                    Inspect LP Risk <ArrowRight className="h-3 w-3" />
                  </button>
                )}
                {onJumpToExecution && data.pool.baseMint && (
                  <button
                    type="button"
                    onClick={() => onJumpToExecution(data.pool!.baseMint, data.pool!.address)}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                  >
                    Audit Execution <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Rule (Click to Focus)</th>
                  <th className="py-2 pr-3 text-right">Gross</th>
                  <th className="py-2 pr-3 text-right">Cost Drag</th>
                  <th className="py-2 pr-3 text-right">Net Return</th>
                  <th className="py-2 pr-3 text-right">Max DD</th>
                  <th className="py-2 pr-3 text-right">95% VaR</th>
                  <th className="py-2 pr-3 text-right">99% CVaR</th>
                  <th className="py-2 pr-3 text-right">Sharpe</th>
                  <th className="py-2 text-right">Win %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono-num">
                {data.benchmarks.map((b) => {
                  const active = b.strategy === strategy;
                  return (
                    <tr
                      key={b.strategy}
                      onClick={() => setStrategy(b.strategy)}
                      className={`cursor-pointer transition ${
                        active ? 'bg-emerald-500/10' : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-2 pr-3 font-sans font-semibold text-slate-200">
                        {b.label}{' '}
                        {active && (
                          <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-300">
                        {fmtPct(b.grossReturnPct)}
                      </td>
                      <td className="py-2 pr-3 text-right text-amber-400">
                        -{b.costDragPct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-semibold ${
                          b.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtPct(b.netReturnPct)}
                      </td>
                      <td className="py-2 pr-3 text-right text-rose-400">
                        -{b.maxDrawdownPct.toFixed(2)}%
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-300">
                        -{b.var95Pct.toFixed(2)}%
                      </td>
                      <td className="py-2 pr-3 text-right text-rose-300">
                        -{b.cvar99Pct.toFixed(2)}%
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-200">
                        {fmtNum(b.sharpeRatio)}
                      </td>
                      <td className="py-2 text-right text-slate-300">
                        {b.winRatePct.toFixed(1)}% ({b.tradeCount})
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Basket Breakdown OR Single Pool Trade Log */}
      {mode === 'basket' && basket && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Unbiased Cohort Breakdown (Live Blue-Chips + Trending + Dead/Delisted Solana Tokens)
            </h3>
            <span className="text-[11px] text-slate-400">
              Source: CoinGecko <code className="text-slate-300">/coins/list?status=inactive</code> + <code className="text-slate-300">include_inactive_source=true</code> + <code className="text-slate-300">/trending_pools</code>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Pool</th>
                  <th className="py-2 pr-3">Tier</th>
                  <th className="py-2 pr-3 text-right">TVL</th>
                  <th className="py-2 pr-3 text-right">Asset Return</th>
                  <th className="py-2 pr-3 text-right">Gross Strat</th>
                  <th className="py-2 pr-3 text-right">Cost Drag</th>
                  <th className="py-2 pr-3 text-right">Net Strat</th>
                  <th className="py-2 pr-3 text-right">Max DD</th>
                  <th className="py-2 text-right">Regime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-num">
                {basket.runs.map((r) => (
                  <tr key={r.poolAddress} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-3 font-sans font-medium text-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('single');
                          setPoolAddress(r.poolAddress);
                        }}
                        className="text-left hover:text-emerald-300"
                      >
                        {r.poolName}{' '}
                        <span className="text-[10px] text-slate-500">({r.dex})</span>
                      </button>
                    </td>
                    <td className="py-2 pr-3 font-sans">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          r.category === 'bluechip'
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : r.category === 'trending'
                              ? 'bg-amber-500/15 text-amber-300'
                              : r.category === 'delisted_dead'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-slate-700/60 text-slate-300'
                        }`}
                      >
                        {r.category === 'delisted_dead' ? 'inactive_src' : r.category}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">
                      {fmtUsd(r.reserveUsd, true)}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right ${
                        r.underlyingReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtPct(r.underlyingReturnPct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">
                      {fmtPct(r.grossReturnPct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-amber-400">
                      {Math.abs(r.costDragPct) < 0.005 ? '0.00%' : `-${Math.abs(r.costDragPct).toFixed(2)}%`}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-semibold ${
                        r.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtPct(r.netReturnPct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-rose-400">
                      {Math.abs(r.maxDrawdownPct) < 0.005 ? '0.00%' : `-${Math.abs(r.maxDrawdownPct).toFixed(2)}%`}
                    </td>
                    <td className="py-2 text-right font-sans">
                      {r.cohortStatus === 'DEAD_DELISTED' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          <ShieldAlert className="h-3 w-3" /> DEAD / DELISTED
                        </span>
                      ) : r.cohortStatus === 'DRAWDOWN_COLLAPSED' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          <ShieldAlert className="h-3 w-3" /> COLLAPSED
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          SURVIVOR
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'single' && single && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Audited Decision &amp; Trade Log ({single.trades.length} Fills)
              </h3>
              {data?.pool && (
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono-num text-[11px] text-slate-300">
                  {data.pool.name} · TVL {fmtUsd(data.pool.reserveUsd, true)} · 24h Vol{' '}
                  {fmtUsd(data.pool.volume24hUsd, true)} · {shortAddr(data.pool.address)}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              Provenance: {data?.provenance?.endpoints?.[1]} ({data?.provenance?.ageSeconds ?? 0}s cache)
            </span>
          </div>

          <div className="max-h-64 overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#111827] text-[11px] uppercase text-slate-400">
                <tr className="border-b border-slate-800">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Entry UTC</th>
                  <th className="py-2 pr-3">Exit UTC</th>
                  <th className="py-2 pr-3 text-right">Entry</th>
                  <th className="py-2 pr-3 text-right">Exit</th>
                  <th className="py-2 pr-3 text-right">Size</th>
                  <th className="py-2 pr-3 text-right">Gross</th>
                  <th className="py-2 pr-3 text-right">Fee + Slip</th>
                  <th className="py-2 pr-3 text-right">Net PnL</th>
                  <th className="py-2 text-right">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono-num">
                {single.trades.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-6 text-center font-sans text-slate-500">
                      No signal triggers within selected OHLCV window. Try Z-Score or 90d horizon.
                    </td>
                  </tr>
                ) : (
                  single.trades.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-800/30">
                      <td className="py-1.5 pr-3 text-slate-500">{t.id}</td>
                      <td className="py-1.5 pr-3 text-slate-300">
                        {t.entryIso.slice(2, 16).replace('T', ' ')}
                      </td>
                      <td className="py-1.5 pr-3 text-slate-300">
                        {t.exitIso.slice(2, 16).replace('T', ' ')}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {fmtPrice(t.entryPrice)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {fmtPrice(t.exitPrice)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {fmtUsd(t.sizeUsd)}
                      </td>
                      <td
                        className={`py-1.5 pr-3 text-right ${
                          t.grossPnlUsd >= 0 ? 'text-slate-200' : 'text-rose-400'
                        }`}
                      >
                        {fmtUsd(t.grossPnlUsd)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-amber-400">
                        -{fmtUsd(t.feeUsd + t.slippageUsd)}
                      </td>
                      <td
                        className={`py-1.5 pr-3 text-right font-semibold ${
                          t.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {t.netPnlUsd >= 0 ? (
                            <TrendingUp className="h-3 w-3" />
                          ) : (
                            <TrendingDown className="h-3 w-3" />
                          )}
                          {fmtUsd(t.netPnlUsd)}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-sans text-[11px] text-slate-400">
                        {t.exitReason}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
  tooltip,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'emerald' | 'amber' | 'rose' | 'slate';
  tooltip?: { summary: string; formula?: string };
}) {
  const valueClass =
    tone === 'emerald'
      ? 'text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-400'
        : tone === 'rose'
          ? 'text-rose-400'
          : 'text-slate-100';
  return (
    <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
      <div className="flex items-center justify-between gap-1 text-[11px] uppercase tracking-wider text-slate-400">
        <span>{label}</span>
        {tooltip && (
          <QuantTooltip label={label} summary={tooltip.summary} formula={tooltip.formula} />
        )}
      </div>
      <div className={`mt-1 font-mono-num text-lg font-semibold ${valueClass}`}>{value}</div>
      <div className="mt-0.5 font-mono-num text-[11px] leading-snug text-slate-400">{sub}</div>
    </div>
  );
}
