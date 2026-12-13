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
  if (isDiag) return 'bg-tq-elevated text-tq-ink-strong font-bold';
  if (v >= 0.72) return 'bg-tq-surface-alt text-tq-neg font-semibold';
  if (v >= 0.4) return 'bg-tq-surface-alt text-tq-warn';
  if (v <= -0.15) return 'bg-tq-accent-soft text-tq-pos font-semibold';
  return 'bg-tq-surface-alt text-tq-ink';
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
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <GitCompareArrows className="h-4 w-4 text-tq-accent" />
            Cross-Asset &amp; RWA Crash-Tail Correlation Matrix
            <QuantTooltip
              label="Pearson vs Spearman & SOL Q25 Crash-Tail Dependence"
              summary="Quantifies whether Solana tokenized equities (NVDAx, TSLAx, AAPLx, COINx, SPYx) stay uncorrelated during SOL's worst 25% daily return crash days or converge into contagion."
              formula="Crash_Tail_Beta = Cov(R_asset, R_SOL | R_SOL ≤ Q₂₅) / Var(R_SOL | R_SOL ≤ Q₂₅)"
            />
          </h3>
          {matrix && (
            <p className="mt-0.5 tnum text-[11px] text-tq-muted">
              Best Crash Diversifier:{' '}
              <strong className="text-tq-pos">{matrix.bestDiversifierSymbol}</strong> · Highest Contagion:{' '}
              <strong className="text-tq-neg">{matrix.highestContagionSymbol}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 tnum text-[11px]">
          {([30, 60, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDaysChange(d)}
              className={`min-h-[44px] min-w-[44px] rounded border px-2.5 py-1 lg:min-h-0 lg:min-w-0 sm:px-2 ${
                days === d
                  ? 'border-tq-accent bg-tq-accent-soft font-semibold text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMetric(metric === 'pearson' ? 'spearman' : 'pearson')}
            className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 font-medium text-tq-info hover:border-tq-accent lg:min-h-0"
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
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-tq-border bg-tq-surface-alt p-1.5 text-tq-ink hover:border-tq-accent lg:min-h-0 lg:min-w-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-2 text-xs text-tq-neg">
          {error}
        </div>
      )}

      {loading && !matrix ? (
        <div className="flex h-36 items-center justify-center rounded border border-tq-border bg-tq-surface-alt p-4 text-xs text-tq-muted">
          Computing {days}d daily log-return Pearson, Spearman &amp; SOL Q25 crash-tail matrix...
        </div>
      ) : (
        matrix && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div tabIndex={0} className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1 text-center tnum text-[11px]">
                <thead>
                  <tr className="text-[10px] text-tq-muted">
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
                      <td className="pr-2 text-left font-sans font-semibold text-tq-ink">{rowSym}</td>
                      {grid[i]?.map((val, j) => (
                        <td
                          key={`${rowSym}-${matrix.symbols[j]}`}
                          className={`rounded border border-tq-border/60 px-1.5 py-1 ${cellTone(val, i === j)}`}
                        >
                          {val.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div tabIndex={0} className="overflow-x-auto">
              <table className="w-full text-left tnum text-xs">
                <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
                  <tr>
                    <th className="py-1.5 pr-2">Asset vs SOL</th>
                    <th className="py-1.5 pr-2 text-right">
                      {metric === 'pearson' ? 'Full ρ (P)' : 'Full ρ (S)'}
                    </th>
                    <th className="py-1.5 pr-2 text-right">Crash Q25</th>
                    <th className="py-1.5 pr-2 text-right">Crash β</th>
                    <th className="py-1.5 text-right">Regime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tq-border">
                  {matrix.crashTailRows.map((row) => (
                    <tr key={row.symbol}>
                      <td className="py-1.5 pr-2 font-sans font-semibold text-tq-ink">
                        {row.symbol}
                        {row.isRwa && (
                          <span className="ml-1.5 rounded border border-tq-border bg-tq-surface-alt px-1 py-0.5 text-[9px] text-tq-info">
                            RWA
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">
                        {(metric === 'pearson' ? row.fullPearson : row.fullSpearman).toFixed(2)}
                      </td>
                      <td
                        className={`py-1.5 pr-2 text-right font-semibold ${
                          row.crashTailCorr <= 0.2
                            ? 'text-tq-pos'
                            : row.crashTailCorr >= 0.65
                              ? 'text-tq-neg'
                              : 'text-tq-warn'
                        }`}
                      >
                        {row.crashTailCorr.toFixed(2)}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">{row.crashTailBeta.toFixed(2)}</td>
                      <td className="py-1.5 text-right">
                        <span
                          className={`inline-block rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[9px] font-semibold ${
                            row.verdict === 'TRUE_DIVERSIFIER'
                              ? 'text-tq-pos'
                              : row.verdict === 'MILD_HEDGE'
                                ? 'text-tq-warn'
                                : row.verdict === 'LOW_BETA_COMOVEMENT'
                                  ? 'text-tq-info'
                                  : 'text-tq-neg'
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
