'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { GitCompareArrows, RefreshCw } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { CorrelationMatrixResult } from '@/domain/portfolio/correlation';
import { safeFetchJson } from '@/features/shared/fetchClient';

interface CorrelationApiResponse {
  days: number;
  matrix: CorrelationMatrixResult;
  skippedSymbols: string[];
  error?: string;
}

function cellTone(v: number, isDiag: boolean): string {
  if (isDiag) return 'bg-tq-elevated text-slate-200 font-bold';
  if (v >= 0.72) return 'bg-rose-500/20 text-rose-300 font-semibold';
  if (v >= 0.4) return 'bg-amber-500/15 text-amber-300';
  if (v <= -0.15) return 'bg-emerald-500/20 text-emerald-300 font-semibold';
  return 'bg-tq-surface-alt text-slate-300';
}

export function CorrelationMatrixPanel() {
  const [days, setDays] = useState<30 | 60 | 90>(60);
  const [metric, setMetric] = useState<'pearson' | 'spearman'>('pearson');
  const [data, setData] = useState<CorrelationApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMatrix = useCallback(async (lookback: number, signal?: AbortSignal) => {
    try {
      const json = await safeFetchJson<CorrelationApiResponse>(`/api/correlation?days=${lookback}`, {
        signal,
      });
      setData(json);
      setError(null);
    } catch (e) {
      if (!signal?.aborted) {
        setData(null);
        setError(e instanceof Error ? e.message : 'Correlation load failed');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      void loadMatrix(days, ctrl.signal);
    }, 10);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [days, loadMatrix]);

  const handleDaysChange = (nextDays: 30 | 60 | 90) => {
    setDays(nextDays);
    setLoading(true);
    setError(null);
  };

  const matrix = data?.matrix;
  const grid = matrix ? (metric === 'pearson' ? matrix.pearsonMatrix : matrix.spearmanMatrix) : [];

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <GitCompareArrows className="h-4 w-4 text-emerald-400" />
            Cross-Asset &amp; RWA Crash-Tail Correlation Matrix
            <QuantTooltip
              label="Pearson vs Spearman & SOL Q25 Crash-Tail Dependence"
              summary="Quantifies whether Solana tokenized equities (NVDAx, TSLAx, AAPLx, COINx, SPYx) stay uncorrelated during SOL's worst 25% daily return crash days or converge into contagion."
              formula="Crash_Tail_Beta = Cov(R_asset, R_SOL | R_SOL ≤ Q₂₅) / Var(R_SOL | R_SOL ≤ Q₂₅)"
            />
          </h3>
          {matrix && (
            <p className="mt-0.5 font-mono-num text-[11px] text-slate-400">
              Best Crash Diversifier:{' '}
              <strong className="text-emerald-400">{matrix.bestDiversifierSymbol}</strong> · Highest Contagion:{' '}
              <strong className="text-rose-400">{matrix.highestContagionSymbol}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[11px]">
          {([30, 60, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDaysChange(d)}
              className={`min-h-[44px] min-w-[44px] rounded border px-2.5 py-1 transition lg:min-h-0 lg:min-w-0 sm:px-2 ${
                days === d
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMetric(metric === 'pearson' ? 'spearman' : 'pearson')}
            className="min-h-[44px] rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-cyan-300 transition hover:bg-cyan-500/25 lg:min-h-0"
          >
            {metric === 'pearson' ? 'Pearson (ρ)' : 'Spearman Rank'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadMatrix(days);
            }}
            aria-label="Reload correlation matrix"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-tq-border bg-tq-surface-alt p-1.5 text-slate-300 hover:text-white lg:min-h-0 lg:min-w-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading && !matrix ? (
        <div className="h-44 animate-pulse rounded-lg border border-tq-border bg-tq-surface-alt p-4 text-xs text-slate-400">
          Computing {days}d daily log-return Pearson, Spearman &amp; SOL Q25 crash-tail matrix...
        </div>
      ) : (
        matrix && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1 text-center font-mono-num text-[11px]">
                <thead>
                  <tr className="text-[10px] text-slate-400">
                    <th className="py-1 pr-2 text-left">Asset</th>
                    {matrix.symbols.map((sym) => (
                      <th key={sym} className="px-1 py-1 font-semibold">
                        {sym}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.symbols.map((rowSym, i) => (
                    <tr key={rowSym}>
                      <td className="pr-2 text-left font-sans font-semibold text-slate-200">{rowSym}</td>
                      {grid[i]?.map((val, j) => (
                        <td
                          key={`${rowSym}-${matrix.symbols[j]}`}
                          className={`rounded px-1.5 py-1 ${cellTone(val, i === j)}`}
                        >
                          {val.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono-num text-xs">
                <thead className="border-b border-tq-border text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-2">Asset vs SOL</th>
                    <th className="py-1.5 pr-2 text-right">
                      <span className="normal-case">
                        {metric === 'pearson' ? 'Full ρ (P)' : 'Full ρ (S)'}
                      </span>
                    </th>
                    <th className="py-1.5 pr-2 text-right">Crash Q25</th>
                    <th className="py-1.5 pr-2 text-right">
                      <span className="normal-case">Crash β</span>
                    </th>
                    <th className="py-1.5 text-right">Regime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {matrix.crashTailRows.map((row) => (
                    <tr key={row.symbol}>
                      <td className="py-1.5 pr-2 font-sans font-semibold text-slate-200">
                        {row.symbol}
                        {row.isRwa && (
                          <span className="ml-1.5 rounded bg-cyan-500/15 px-1 py-0.5 text-[9px] text-cyan-300">
                            RWA
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-slate-300">
                        {(metric === 'pearson' ? row.fullPearson : row.fullSpearman).toFixed(2)}
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-semibold ${row.crashTailCorr <= 0.2 ? 'text-emerald-400' : row.crashTailCorr >= 0.65 ? 'text-rose-400' : 'text-amber-300'}`}>
                        {row.crashTailCorr.toFixed(2)}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-slate-300">{row.crashTailBeta.toFixed(2)}</td>
                      <td className="py-1.5 text-right">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                            row.verdict === 'TRUE_DIVERSIFIER'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : row.verdict === 'MILD_HEDGE'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : row.verdict === 'LOW_BETA_COMOVEMENT'
                                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                                  : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {row.verdict === 'LOW_BETA_COMOVEMENT'
                            ? 'LOW-BETA CO-MOVEMENT'
                            : row.verdict.replace(/_/g, ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}
