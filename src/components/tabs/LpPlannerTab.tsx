'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Calculator, Layers } from 'lucide-react';
import { ImpermanentLossChart } from '@/components/QuantCharts';
import { fmtNum, fmtPct, fmtUsd } from '@/lib/format';
import { PRESET_TOKENS } from '@/lib/presets';
import type { IlCurvePoint, LpPoolEvaluation, SolanaPoolSummary } from '@/lib/types';

interface LpApiResponse {
  mint: string;
  capitalUsd: number;
  horizonDays: number;
  range: { lowerPct: number; upperPct: number; lowerRatio: number; upperRatio: number };
  referencePool: SolanaPoolSummary;
  volatility: { annualizedVolPct: number; dailyVolPct: number; ohlcvBars: number };
  evaluations: LpPoolEvaluation[];
  ilCurve: IlCurvePoint[];
  provenance?: { endpoints: string[]; cached: boolean; ageSeconds: number };
  error?: string;
}

export function LpPlannerTab() {
  const [mint, setMint] = useState(PRESET_TOKENS[0].mint);
  const [customMint, setCustomMint] = useState('');
  const [capitalUsd, setCapitalUsd] = useState(10_000);
  const [horizonDays, setHorizonDays] = useState(30);
  const [lowerPct, setLowerPct] = useState(-15);
  const [upperPct, setUpperPct] = useState(20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LpApiResponse | null>(null);

  const fetchLp = useCallback(async (signal?: AbortSignal) => {
    try {
      const qs = new URLSearchParams({
        mint,
        capitalUsd: String(capitalUsd),
        horizonDays: String(horizonDays),
        lowerPct: String(lowerPct),
        upperPct: String(upperPct),
      });
      const res = await fetch(`/api/lp?${qs.toString()}`, { signal });
      const json = (await res.json()) as LpApiResponse;
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
      setError(null);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(e instanceof Error ? e.message : 'LP evaluation failed');
      }
    } finally {
      setLoading(false);
    }
  }, [mint, capitalUsd, horizonDays, lowerPct, upperPct]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      void fetchLp(controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [fetchLp]);

  const topCleanEval = data?.evaluations.find((e) => !e.isAnomalyFlagged) ?? data?.evaluations[0];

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
          <div className="flex items-end">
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
              {loading ? 'Recalculating...' : 'Recompute LP Risk'}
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
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Realized Volatility (Ann.)
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-amber-400">
                {data.volatility.annualizedVolPct.toFixed(1)}%
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Daily σ {data.volatility.dailyVolPct.toFixed(2)}% ({data.volatility.ohlcvBars}h bars)
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Top Pool Effective APR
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
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Expected {horizonDays}d CLMM IL
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-rose-400">
                {topCleanEval ? fmtPct(topCleanEval.expectedClmmIlHorizonPct) : '—'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Full-range CPMM: {topCleanEval ? fmtPct(topCleanEval.expectedCpmmIlHorizonPct) : '—'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Net Edge vs HODL ({horizonDays}d)
              </div>
              <div
                className={`mt-1 font-mono-num text-lg font-semibold ${
                  (topCleanEval?.netClmmEdgeVsHodlPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {topCleanEval ? fmtPct(topCleanEval.netClmmEdgeVsHodlPct) : '—'}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Est. Net: {topCleanEval ? fmtUsd(topCleanEval.projectedNetUsd) : '$0'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Exact CPMM @ 2.0x Move
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-cyan-400">
                -5.72%
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                2√r/(1+r) − 1 invariant
              </div>
            </div>
          </div>

          <ImpermanentLossChart
            curve={data.ilCurve}
            lowerRatio={data.range.lowerRatio}
            upperRatio={data.range.upperRatio}
          />

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Layers className="h-3.5 w-3.5 text-cyan-400" />
                Cross-DEX Pool Comparison (Raydium / Orca / Meteora / PumpSwap)
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: CoinGecko `/tokens/{mint.slice(0, 6)}.../pools` + 168h OHLCV
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Pool & Venue</th>
                    <th className="py-2 pr-3 text-right">Fee Tier</th>
                    <th className="py-2 pr-3 text-right">TVL</th>
                    <th className="py-2 pr-3 text-right">24h Vol</th>
                    <th className="py-2 pr-3 text-right">Full APR</th>
                    <th className="py-2 pr-3 text-right">Range APR</th>
                    <th className="py-2 pr-3 text-right">Exp {horizonDays}d IL</th>
                    <th className="py-2 pr-3 text-right">Net vs HODL</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-num">
                  {data.evaluations.map((ev) => (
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
                      <td className="py-2 pr-3 text-right text-slate-300">
                        {fmtNum(ev.fullRangeFeeAprPct, 1)}%
                      </td>
                      <td className="py-2 pr-3 text-right text-cyan-400">
                        {fmtNum(ev.effectiveRangeFeeAprPct, 1)}%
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
                          ev.netClmmEdgeVsHodlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtPct(ev.netClmmEdgeVsHodlPct)}
                      </td>
                      <td className="py-2 text-right font-sans">
                        {ev.isAnomalyFlagged ? (
                          <span
                            title={ev.anomalyReason}
                            className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300"
                          >
                            <AlertTriangle className="h-3 w-3" /> Spoof Alert
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            Verified
                          </span>
                        )}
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
