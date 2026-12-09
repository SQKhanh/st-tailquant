'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { ImpermanentLossChart } from '@/components/charts/ImpermanentLossChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import type { BreakEvenVolatilityReport, DeltaHedgedCarryReport } from '@/domain/lp/carry-hedging';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve } from '@/domain/lp/math';
import { fmtPct } from '@/domain/shared/format';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';
import { LpPoolsTable } from './LpPoolsTable';
import { LpShockSimulator } from './LpShockSimulator';
import { LpWhaleHoldersSection } from './LpWhaleHoldersSection';
import { VolatilityAndCarryPanel } from './VolatilityAndCarryPanel';

interface LpApiResponse {
  mint: string;
  referencePool: SolanaPoolSummary;
  pools: SolanaPoolSummary[];
  volatility: {
    annualizedVol: number;
    annualizedVolPct: number;
    dailyVolPct: number;
    ohlcvBars: number;
  };
  volEstimators?: VolatilityEstimatorReport;
  hedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  whaleHolders: WhaleHolderSummary | null;
  error?: string;
}

export function LpPlannerTab({
  selectedMintOverride,
  onScanHolderWallet,
}: {
  selectedMintOverride?: string | null;
  onScanHolderWallet?: (address: string) => void;
}) {
  const initialMint =
    selectedMintOverride && isValidBase58(selectedMintOverride)
      ? selectedMintOverride
      : PRESET_TOKENS[0].mint;
  const [mint, setMint] = useState(initialMint);
  const [customMint, setCustomMint] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [capitalUsd, setCapitalUsd] = useState(10_000);
  const [horizonDays, setHorizonDays] = useState(30);
  const [lowerPct, setLowerPct] = useState(-15);
  const [upperPct, setUpperPct] = useState(20);
  const [shockPct, setShockPct] = useState(-20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LpApiResponse | null>(null);

  const fetchLp = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/lp?mint=${encodeURIComponent(mint)}`, { signal });
        const json = (await res.json()) as LpApiResponse;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
      } catch (e) {
        if (!signal?.aborted) setError(e instanceof Error ? e.message : 'LP evaluation failed');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void fetchLp(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [fetchLp]);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = 1 + upperPct / 100;

  const evaluations = useMemo(() => {
    if (!data?.pools?.length) return [];
    const annVol = data.volatility.annualizedVol ?? Math.max(0.05, data.volatility.annualizedVolPct / 100);
    return evaluateLpPools(data.pools, annVol, capitalUsd, horizonDays, lowerRatio, upperRatio);
  }, [data, capitalUsd, horizonDays, lowerRatio, upperRatio]);

  const ilCurve = useMemo(() => buildIlCurve(lowerRatio, upperRatio), [lowerRatio, upperRatio]);
  const topCleanEval = evaluations.find((e) => !e.isAnomalyFlagged) ?? evaluations[0];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Token Presets:
            </span>
            {PRESET_TOKENS.map((t) => (
              <button
                key={t.mint}
                type="button"
                onClick={() => {
                  setInputWarning(null);
                  setMint(t.mint);
                }}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                  mint === t.mint
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.symbol}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isValidBase58(customMint)) {
                setInputWarning('Invalid Solana Base58 mint address (must be 32–44 valid chars).');
                return;
              }
              setInputWarning(null);
              setMint(customMint.trim());
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Paste SPL mint address..."
              className="w-full min-w-0 flex-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-600 sm:w-56"
            />
            <button
              type="submit"
              className="rounded-md bg-cyan-500/20 px-3 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/30"
            >
              Load Mint
            </button>
          </form>
        </div>

        {inputWarning && (
          <div className="mb-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-300">
            {inputWarning}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">LP Deposit ($)</label>
            <input
              type="number"
              value={capitalUsd}
              min={100}
              step={1000}
              onChange={(e) => setCapitalUsd(Number(e.target.value) || 10000)}
              className="w-full rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">Horizon (Days)</label>
            <select
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="w-full rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200"
            >
              <option value={7}>7 Days</option>
              <option value={30}>30 Days</option>
              <option value={90}>90 Days</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              CLMM Lower ({lowerPct}%)
            </label>
            <input
              type="range"
              min={-60}
              max={-5}
              step={5}
              value={lowerPct}
              onChange={(e) => setLowerPct(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              CLMM Upper (+{upperPct}%)
            </label>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={upperPct}
              onChange={(e) => setUpperPct(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>
          <div className="col-span-2 flex items-end md:col-span-1">
            <button
              type="button"
              onClick={() => void fetchLp()}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Calculator className="h-3.5 w-3.5" />
              {loading ? 'Refreshing...' : 'Refresh Live Data'}
            </button>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void fetchLp()} />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <MetricCard
              label="Realized Vol (Ann.)"
              value={`${data.volatility.annualizedVolPct.toFixed(1)}%`}
              sub={`Daily σ ${data.volatility.dailyVolPct.toFixed(2)}% (${data.volatility.ohlcvBars}h bars)`}
              tone="amber"
            />
            <MetricCard
              label="Range Fee APR"
              value={topCleanEval ? `${topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}%` : '—'}
              sub={topCleanEval ? `${topCleanEval.clmmEfficiencyMultiplier.toFixed(2)}x CLMM · ${topCleanEval.timeInRangeProbPct.toFixed(0)}% in-range` : ''}
              tone="emerald"
            />
            <MetricCard
              label="1st-Passage Breach"
              value={topCleanEval ? `${topCleanEval.firstPassageTouchProbPct.toFixed(0)}% Touch` : '—'}
              sub={
                topCleanEval
                  ? `Terminal ${topCleanEval.terminalOutOfRangeProbPct.toFixed(0)}% (↓${topCleanEval.lowerBreachProbPct.toFixed(0)}% ↑${topCleanEval.upperBreachProbPct.toFixed(0)}%)`
                  : '—'
              }
              tone="rose"
              tooltip={{
                label: 'Continuous First-Passage Touch vs Terminal Breach',
                summary:
                  'Reflection Principle barrier probability guarantees Continuous Path Touch Prob ≥ Terminal Expiry Breach Prob under GBM diffusion.',
                formula: 'P_touch(τ) ≥ P_terminal(τ)',
              }}
            />
            <MetricCard
              label="LVR-Adjusted Edge"
              value={topCleanEval ? fmtPct(topCleanEval.netClmmEdgeAfterLvrPct) : '—'}
              sub={
                topCleanEval
                  ? `LVR -${topCleanEval.expectedLvrCostPct.toFixed(2)}% · Rebal -${topCleanEval.rebalanceDragPct.toFixed(2)}%`
                  : '$0'
              }
              tone={(topCleanEval?.netClmmEdgeAfterLvrPct ?? 0) >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                label: 'Milionis LVR & Sigma-Coupled Rebalance Cost',
                summary:
                  'Separates ongoing Loss-Versus-Rebalancing (σ² arbitrage bleed) from discrete range-reset gas/slippage drag.',
                formula: 'Net_LVR = Fees − LVR(σ²,√t) − Rebal_Drag',
              }}
            />
            <MetricCard
              label="Top-10 Whales"
              value={data.whaleHolders ? `${data.whaleHolders.top10Pct.toFixed(1)}%` : 'N/A'}
              sub={data.whaleHolders ? `Top 1 wallet: ${data.whaleHolders.top1Pct.toFixed(1)}%` : 'CoinGecko /top_holders'}
              tone={(data.whaleHolders?.top10Pct ?? 0) > 50 ? 'rose' : 'cyan'}
              className="col-span-2 md:col-span-1"
            />
          </div>

          {topCleanEval && (
            <LpShockSimulator
              capitalUsd={capitalUsd}
              horizonDays={horizonDays}
              lowerPct={lowerPct}
              upperPct={upperPct}
              shockPct={shockPct}
              setShockPct={setShockPct}
              fullRangeFeeAprPct={topCleanEval.fullRangeFeeAprPct}
              effectiveRangeFeeAprPct={topCleanEval.effectiveRangeFeeAprPct}
            />
          )}

          <ImpermanentLossChart curve={ilCurve} lowerRatio={lowerRatio} upperRatio={upperRatio} />
          <VolatilityAndCarryPanel volEstimators={data.volEstimators} hedgedCarry={data.hedgedCarry} />
          <LpPoolsTable evaluations={evaluations} horizonDays={horizonDays} mint={mint} />
          <LpWhaleHoldersSection
            whaleHolders={data.whaleHolders}
            onScanHolderWallet={onScanHolderWallet}
          />
        </>
      )}
    </div>
  );
}
