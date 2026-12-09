'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, Layers, Sliders, Users } from 'lucide-react';
import { ImpermanentLossChart } from '@/components/QuantCharts';
import { QuantTooltip } from '@/components/QuantTooltip';
import { fmtNum, fmtPct, fmtUsd, shortAddr } from '@/lib/format';
import { buildIlCurve, evaluateLpPools, simulateLpScenario } from '@/lib/lp-math';
import { PRESET_TOKENS } from '@/lib/presets';
import type { SolanaPoolSummary, WhaleHolderSummary } from '@/lib/types';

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
  whaleHolders: WhaleHolderSummary | null;
  provenance?: { endpoints: string[]; cached: boolean; ageSeconds: number };
  error?: string;
}

export function LpPlannerTab({
  selectedMintOverride,
  onScanHolderWallet,
}: {
  selectedMintOverride?: string | null;
  onScanHolderWallet?: (address: string) => void;
}) {
  const [mint, setMint] = useState(selectedMintOverride || PRESET_TOKENS[0].mint);
  const [customMint, setCustomMint] = useState('');
  const [capitalUsd, setCapitalUsd] = useState(10_000);
  const [horizonDays, setHorizonDays] = useState(30);
  const [lowerPct, setLowerPct] = useState(-15);
  const [upperPct, setUpperPct] = useState(20);
  const [shockPct, setShockPct] = useState(-20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LpApiResponse | null>(null);

  useEffect(() => {
    if (selectedMintOverride) {
      const t = setTimeout(() => setMint(selectedMintOverride), 0);
      return () => clearTimeout(t);
    }
  }, [selectedMintOverride]);

  // Only fetch CoinGecko /pools, 168h OHLCV, and /top_holders when `mint` changes
  // (slider adjustments recompute locally in 0ms -> zero net::ERR_ABORTED!)
  const fetchLp = useCallback(
    async (isActive: () => boolean = () => true) => {
      try {
        const res = await fetch(`/api/lp?mint=${encodeURIComponent(mint)}`);
        const json = (await res.json()) as LpApiResponse;
        if (!isActive()) return;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
        setError(null);
      } catch (e) {
        if (isActive()) {
          setError(e instanceof Error ? e.message : 'LP evaluation failed');
        }
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void fetchLp(() => active);
    }, 80);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [fetchLp]);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = 1 + upperPct / 100;

  const evaluations = useMemo(() => {
    if (!data?.pools?.length) return [];
    const annVol =
      data.volatility.annualizedVol ?? Math.max(0.05, data.volatility.annualizedVolPct / 100);
    return evaluateLpPools(
      data.pools,
      annVol,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio
    );
  }, [data, capitalUsd, horizonDays, lowerRatio, upperRatio]);

  const ilCurve = useMemo(() => buildIlCurve(lowerRatio, upperRatio), [lowerRatio, upperRatio]);

  const topCleanEval = evaluations.find((e) => !e.isAnomalyFlagged) ?? evaluations[0];

  const scenario = useMemo(() => {
    if (!topCleanEval) return null;
    return simulateLpScenario({
      capitalUsd,
      shockPct,
      lowerRatio,
      upperRatio,
      fullRangeFeeAprPct: topCleanEval.fullRangeFeeAprPct,
      effectiveRangeFeeAprPct: topCleanEval.effectiveRangeFeeAprPct,
      horizonDays,
    });
  }, [topCleanEval, capitalUsd, shockPct, lowerRatio, upperRatio, horizonDays]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Token Presets:
            </span>
            {PRESET_TOKENS.map((t) => (
              <button
                key={t.mint}
                type="button"
                onClick={() => setMint(t.mint)}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                  mint === t.mint
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.symbol}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customMint.trim().length >= 32) setMint(customMint.trim());
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Paste SPL mint address..."
              className="w-full min-w-0 flex-1 rounded-md border border-slate-700 bg-[#0b101b] px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-600 sm:w-56"
            />
            <button
              type="submit"
              className="rounded-md bg-cyan-500/20 px-3 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/30"
            >
              Load Mint
            </button>
          </form>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              LP Deposit ($)
            </label>
            <input
              type="number"
              value={capitalUsd}
              min={100}
              step={1000}
              onChange={(e) => setCapitalUsd(Number(e.target.value) || 10000)}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 font-mono-num text-xs text-slate-200"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-slate-400">
              Horizon (Days)
            </label>
            <select
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="w-full rounded-md border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 font-mono-num text-xs text-slate-200"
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
              onClick={() => {
                setLoading(true);
                void fetchLp();
              }}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Calculator className="h-3.5 w-3.5" />
              {loading ? 'Refreshing...' : 'Refresh Live Data'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Realized Vol (Ann.)</span>
                <QuantTooltip
                  label="Annualized Realized Volatility"
                  summary="Measured sample volatility of hourly log returns from CoinGecko 168h OHLCV candles."
                  formula="σ = std(ln(C_t/C_{t-1})) × √8760"
                />
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-amber-400">
                {data.volatility.annualizedVolPct.toFixed(1)}%
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Daily σ {data.volatility.dailyVolPct.toFixed(2)}% ({data.volatility.ohlcvBars}h bars)
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Range Fee APR</span>
                <QuantTooltip
                  label="CLMM Effective Range APR"
                  summary="24h pool fee APR scaled by capital efficiency inside [Pa, Pb] and expected in-range probability."
                  formula="APR = (Vol24×Fee/TVL)×365 × Eff × P_in_range"
                />
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-emerald-400">
                {topCleanEval ? `${topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}%` : '—'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {topCleanEval
                  ? `${topCleanEval.clmmEfficiencyMultiplier.toFixed(2)}x CLMM · ${topCleanEval.timeInRangeProbPct.toFixed(0)}% in-range`
                  : ''}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Exp. {horizonDays}d CLMM IL &amp; Breach</span>
                <QuantTooltip
                  label="Expected IL & Out-of-Range Breach Probability"
                  summary="Numerical expectation of exact CLMM divergence loss plus lognormal end-of-horizon range breach probability (downside Pa / upside Pb)."
                  formula="P_out = N(z_low) + (1 − N(z_high))"
                />
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-rose-400">
                {topCleanEval ? fmtPct(topCleanEval.expectedClmmIlHorizonPct) : '—'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {topCleanEval
                  ? `Breach ${topCleanEval.outOfRangeProbPct.toFixed(0)}% (↓${topCleanEval.lowerBreachProbPct.toFixed(0)}% ↑${topCleanEval.upperBreachProbPct.toFixed(0)}%)`
                  : '—'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Post-Rebal Edge vs HODL</span>
                <QuantTooltip
                  label="Net LP Edge After Rebalance Drag"
                  summary="Projected fee yield minus expected impermanent loss minus Solana rebalance swap/priority-fee overhead."
                  formula="Net = Fees + IL − Rebal_Drag"
                />
              </div>
              <div
                className={`mt-1 font-mono-num text-lg font-semibold ${
                  (topCleanEval?.netClmmEdgeAfterRebalancePct ?? 0) >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {topCleanEval ? fmtPct(topCleanEval.netClmmEdgeAfterRebalancePct) : '—'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {topCleanEval
                  ? `Net ${fmtUsd(topCleanEval.projectedNetUsd)} · Rebal -${topCleanEval.rebalanceDragPct.toFixed(2)}%`
                  : '$0'}
              </div>
            </div>

            <div className="col-span-2 rounded-lg border border-slate-800 bg-[#111827] p-3 md:col-span-1">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Top-10 Whales</span>
                <QuantTooltip
                  label="Top-10 Supply Concentration"
                  summary="Share of total supply held by the top 10 wallets from CoinGecko /top_holders."
                  formula="> 50% indicates concentrated whale exit risk"
                />
              </div>
              <div
                className={`mt-1 font-mono-num text-lg font-semibold ${
                  (data.whaleHolders?.top10Pct ?? 0) > 50 ? 'text-rose-400' : 'text-cyan-400'
                }`}
              >
                {data.whaleHolders ? `${data.whaleHolders.top10Pct.toFixed(1)}%` : 'N/A'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {data.whaleHolders
                  ? `Top 1 wallet: ${data.whaleHolders.top1Pct.toFixed(1)}%`
                  : 'CoinGecko /top_holders'}
              </div>
            </div>
          </div>

          {/* Interactive Spot Shock Scenario Simulator */}
          {scenario && (
            <div data-tour="lp-shock" className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Interactive Price-Shock Scenario Simulator ({horizonDays}d Fees + Exact IL)
                  </h3>
                </div>
                <span
                  className={`rounded px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                    scenario.inRange
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {scenario.inRange
                    ? `IN RANGE (${scenario.priceRatio.toFixed(2)}x)`
                    : `OUT OF RANGE (${scenario.priceRatio.toFixed(2)}x · 100% Single-Asset)`}
                </span>
              </div>

              <div className="mb-3 flex flex-wrap items-center gap-4">
                <div className="min-w-[220px] flex-1">
                  <div className="mb-1 flex justify-between font-mono-num text-xs">
                    <span className="text-slate-400">Simulated Spot Price Move:</span>
                    <span className={shockPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {shockPct >= 0 ? `+${shockPct}%` : `${shockPct}%`} ({scenario.priceRatio.toFixed(2)}x)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={120}
                    step={5}
                    value={shockPct}
                    onChange={(e) => setShockPct(Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[-40, -20, 0, 20, 50].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setShockPct(preset)}
                      className={`rounded border px-2 py-1 font-mono-num text-[11px] ${
                        shockPct === preset
                          ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                          : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset >= 0 ? `+${preset}%` : `${preset}%`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
                  <div className="text-[11px] uppercase text-slate-400">50/50 HODL Benchmark</div>
                  <div className="mt-1 font-mono-num text-base font-semibold text-slate-100">
                    {fmtUsd(scenario.hodlValueUsd)}
                  </div>
                  <div
                    className={`font-mono-num text-xs ${
                      scenario.hodlPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    PnL: {fmtUsd(scenario.hodlPnlUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
                  <div className="text-[11px] uppercase text-slate-400">Full-Range CPMM (Fees + IL)</div>
                  <div className="mt-1 font-mono-num text-base font-semibold text-cyan-300">
                    {fmtUsd(scenario.cpmmValueUsd)}
                  </div>
                  <div className="font-mono-num text-xs text-slate-400">
                    Net PnL:{' '}
                    <span className={scenario.cpmmPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {fmtUsd(scenario.cpmmPnlUsd)}
                    </span>{' '}
                    · IL {fmtUsd(scenario.cpmmIlUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
                  <div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
                    <span>
                      CLMM [{lowerPct}% / +{upperPct}%]
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-500">
                      {scenario.inRange ? `w/ ${horizonDays}d Fee Cushion` : '0d Shock (Halted)'}
                    </span>
                  </div>
                  <div
                    className={`mt-1 font-mono-num text-base font-semibold ${
                      scenario.clmmPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {fmtUsd(scenario.clmmValueUsd)}
                  </div>
                  <div className="font-mono-num text-xs text-slate-400">
                    {scenario.inRange ? 'Net PnL:' : 'Instant PnL:'}{' '}
                    <span className={scenario.clmmPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {fmtUsd(scenario.clmmPnlUsd)}
                    </span>{' '}
                    · IL {fmtUsd(scenario.clmmIlUsd)}
                  </div>
                  {!scenario.inRange && (
                    <div className="mt-1 font-mono-num text-[10px] text-slate-500">
                      0d fees accrued · {horizonDays}d in-range cushion (+{fmtUsd(scenario.clmmMaxFeeCushionUsd)}) lost on breach
                    </div>
                  )}
                </div>
              </div>
              <div
                className={`mt-3 rounded-lg border px-3 py-2 font-mono-num text-[11px] ${
                  scenario.clmmBasePct >= 99.9
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : scenario.clmmQuotePct >= 99.9
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      : 'border-slate-800 bg-[#0b101b] text-cyan-300'
                }`}
              >
                CLMM Inventory Composition at {scenario.priceRatio.toFixed(2)}x:{' '}
                {scenario.compositionAlert}
              </div>
            </div>
          )}

          <ImpermanentLossChart curve={ilCurve} lowerRatio={lowerRatio} upperRatio={upperRatio} />

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Layers className="h-3.5 w-3.5 text-cyan-400" />
                Cross-DEX Pool Comparison &amp; Breakeven Turnover Hurdle
                <QuantTooltip
                  label="Breakeven Turnover Hurdle"
                  summary="Minimum daily Volume/TVL ratio required for fee income to pay off expected impermanent loss."
                  formula="Req_Turnover = (|IL| / Days) / (Fee × CLMM_Mult × InRange)"
                />
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: CoinGecko <code className="text-slate-300">/tokens/{mint.slice(0, 6)}.../pools</code> + 168h OHLCV
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Pool &amp; Venue</th>
                    <th className="py-2 pr-3 text-right">Fee</th>
                    <th className="py-2 pr-3 text-right">TVL</th>
                    <th className="py-2 pr-3 text-right">24h Vol</th>
                    <th className="py-2 pr-3 text-right">Range APR</th>
                    <th className="py-2 pr-3 text-right">Turnover / Req</th>
                    <th className="py-2 pr-3 text-right">Exp {horizonDays}d IL</th>
                    <th className="py-2 pr-3 text-right">Net vs HODL</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-num">
                  {evaluations.map((ev) => {
                    const clearsHurdle = ev.actualDailyTurnoverPct >= ev.breakevenDailyTurnoverPct;
                    return (
                      <tr key={ev.poolAddress} className="hover:bg-slate-800/30">
                        <td className="py-2 pr-3 font-sans">
                          <div className="font-medium text-slate-200">{ev.poolName}</div>
                          <div className="text-[10px] text-slate-500">{ev.dex}</div>
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-300">
                          {(ev.feeTierBps / 100).toFixed(2)}%
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-300">
                          {fmtUsd(ev.reserveUsd, true)}
                        </td>
                        <td className="py-2 pr-3 text-right text-slate-300">
                          {fmtUsd(ev.volume24hUsd, true)}
                        </td>
                        <td className="py-2 pr-3 text-right text-cyan-400">
                          {fmtNum(ev.effectiveRangeFeeAprPct, 1)}%
                        </td>
                        <td
                          className={`py-2 pr-3 text-right ${
                            clearsHurdle ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {ev.actualDailyTurnoverPct.toFixed(0)}% /{' '}
                          {ev.breakevenDailyTurnoverPct.toFixed(0)}%
                        </td>
                        <td className="py-2 pr-3 text-right text-rose-400">
                          {fmtPct(
                            ev.clmmEfficiencyMultiplier > 1
                              ? ev.expectedClmmIlHorizonPct
                              : ev.expectedCpmmIlHorizonPct
                          )}
                        </td>
                        <td
                          className={`py-2 pr-3 text-right font-semibold ${
                            ev.netClmmEdgeAfterRebalancePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {fmtPct(ev.netClmmEdgeAfterRebalancePct)}
                        </td>
                        <td className="py-2 text-right font-sans">
                          {ev.isAnomalyFlagged ? (
                            <span
                              title={ev.anomalyReason}
                              className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300"
                            >
                              <AlertTriangle className="h-3 w-3" /> Spoof Alert
                            </span>
                          ) : clearsHurdle ? (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              Clears IL
                            </span>
                          ) : (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              IL &gt; Fees
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Whale Holders Drill-Down */}
          {data.whaleHolders && data.whaleHolders.holders.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                  Top Whale Supply Concentration (Click Any Holder to Scan Wallet Risk)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Source: CoinGecko <code className="text-slate-300">/tokens/{mint.slice(0, 6)}.../top_holders</code>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                {data.whaleHolders.holders.slice(0, 5).map((h) => (
                  <button
                    key={h.address}
                    type="button"
                    onClick={() => onScanHolderWallet?.(h.address)}
                    className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5 text-left transition hover:border-cyan-500/50"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        #{h.rank} {h.label || 'Whale'}
                      </span>
                      <span className="font-mono-num text-amber-300">
                        {h.percentage.toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-1 font-mono-num text-xs font-semibold text-slate-200">
                      {shortAddr(h.address, 5, 5)}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-400">
                      {fmtUsd(h.valueUsd, true)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
