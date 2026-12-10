'use client';

import React from 'react';
import { Layers } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { ExecutionDepthMatrixResult } from '@/domain/execution/types';
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';

export function DepthMatrixPanel({
  matrix,
  direction,
  activeMint,
  loading,
  error,
  onRetry,
  onSelectRow,
}: {
  matrix: ExecutionDepthMatrixResult | null;
  direction: 'buy' | 'sell';
  activeMint: string;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSelectRow: (mint: string, poolAddress: string) => void;
}) {
  return (
    <div data-tour="execution-matrix" className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            Multi-Asset Live Depth &amp; Optimal Execution Matrix (Solana Benchmarks)
            <QuantTooltip
              label="Multi-Asset Depth Matrix"
              summary="Queries live Jupiter v1 routes at uniform notional across Solana blue-chips, memecoins, and tokenized equities paired with CoinGecko 1h OHLCV realized volatility and Almgren-Chriss drift."
              formula="Sorted by 1× Single-Clip Impact → Optimal TWAP Clips & Net Execution Savings"
            />
          </h3>
          {matrix && (
            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
              Best Depth: {matrix.bestSymbol} · Dispersion {fmtNum(matrix.dispersionBps, 1)} bps
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400">Click any row to open full TWAP &amp; Replay audit</span>
      </div>

      {loading ? (
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-4 font-mono-num text-xs text-slate-400">
          Querying live Jupiter Swap v1 depth curves &amp; CoinGecko 1h OHLCV across 5 Solana markets...
        </div>
      ) : error ? (
        <ErrorBanner message={error} onRetry={onRetry} />
      ) : matrix && matrix.rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Asset</th>
                <th className="py-2 pr-3 text-right">Pool TVL</th>
                <th className="py-2 pr-3 text-right">Spot Ref</th>
                <th className="py-2 pr-3 text-right">1× Impact</th>
                <th className="py-2 pr-3 text-right">Optimal TWAP</th>
                <th className="py-2 pr-3 text-right">Est. Saved</th>
                <th className="py-2 pr-3 text-right">90% Drift Cone</th>
                <th className="py-2 text-right">Fillability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono-num">
              {matrix.rows.map((r) => (
                <tr
                  key={r.mint}
                  onClick={() => onSelectRow(r.mint, r.poolAddress)}
                  className={`cursor-pointer transition hover:bg-slate-800/40 ${
                    activeMint === r.mint ? 'bg-emerald-500/10' : ''
                  }`}
                >
                  <td className="py-2 pr-3 text-slate-500">{r.rank}</td>
                  <td className="py-2 pr-3 font-sans">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-white">{r.symbol}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {r.badge}
                      </span>
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-300">{fmtUsd(r.reserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-slate-200">{fmtPrice(r.referencePriceUsd)}</td>
                  <td
                    className={`py-2 pr-3 text-right font-semibold ${
                      r.singleClipImpactBps === null || r.status === 'UNROUTABLE'
                        ? 'text-rose-400'
                        : r.singleClipImpactBps >= 5_000
                          ? 'text-rose-400'
                          : r.singleClipImpactBps < 25
                            ? 'text-emerald-400'
                            : r.singleClipImpactBps < 75
                              ? 'text-amber-400'
                              : 'text-rose-400'
                    }`}
                  >
                    {r.singleClipImpactBps === null || r.status === 'UNROUTABLE'
                      ? 'UNROUTABLE'
                      : `${fmtNum(r.singleClipImpactBps, 1)} bps`}
                  </td>
                  <td className="py-2 pr-3 text-right text-cyan-300">
                    {r.optimalTwapImpactBps === null
                      ? 'UNROUTABLE'
                      : `${r.optimalSlices}× (${fmtNum(r.optimalTwapImpactBps, 1)} bps)`}
                  </td>
                  <td className="py-2 pr-3 text-right text-emerald-400">
                    {r.singleClipImpactBps === null
                      ? '—'
                      : r.savingsUsd > 0.05
                        ? fmtUsd(r.savingsUsd)
                        : '$0.00'}
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap text-amber-300">
                    {r.almgrenDrift90Usd > 0.05 ? `±${fmtUsd(r.almgrenDrift90Usd)}` : '$0.00'}
                  </td>
                  <td className="py-2 text-right font-sans">
                    <span
                      className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        r.fillabilityTier === 'INSTITUTIONAL_DEEP'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : r.fillabilityTier === 'MODERATE_TWAP'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.fillabilityTier === 'UNROUTABLE'
                        ? 'UNROUTABLE'
                        : r.fillabilityTier === 'LIQUIDITY_EXHAUSTED'
                          ? 'LIQUIDITY EXHAUSTED (>50% impact)'
                          : r.fillabilityTier === 'INSTITUTIONAL_DEEP'
                            ? `DEEP ${direction.toUpperCase()}`
                            : r.fillabilityTier === 'MODERATE_TWAP'
                              ? 'TWAP REQ'
                              : 'THIN TAIL'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
