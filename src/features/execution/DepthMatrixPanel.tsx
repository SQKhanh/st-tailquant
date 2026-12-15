'use client';

import React from 'react';
import { Layers } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { ExecutionDepthMatrixResult } from '@/domain/execution/types';
import { comparisonAvailable, matrixCoverage, volatilityBasis } from '@/features/shared/executionEvidence';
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
    <div data-tour="execution-matrix" className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <Layers className="h-3.5 w-3.5 text-tq-info" />
            Multi-Asset Depth &amp; Execution Matrix (Solana Benchmarks)
            <QuantTooltip
              label="Multi-Asset Depth Matrix"
              summary="Compares indicative Jupiter v1 snapshots at uniform notional across Solana blue-chips, memecoins, and tokenized equities paired with CoinGecko 1h OHLCV realized volatility and Almgren-Chriss drift."
              formula="Sorted by 1× Single-Clip Impact → TWAP clips targeting 25 bps; signed advantage = one-clip impact cost − split impact cost"
            />
          </h3>
          {matrix && (
            <span className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold text-tq-pos">
              {matrixCoverage(matrix)} · Best depth: {matrix.bestSymbol} · Dispersion {fmtNum(matrix.dispersionBps, 1)} bps
            </span>
          )}
        </div>
        <span className="text-[11px] text-tq-muted">Click any row to open full TWAP &amp; Replay audit</span>
      </div>

      {loading ? (
        <div className="rounded border border-tq-border bg-tq-surface-alt p-3.5 tnum text-xs text-tq-muted">
          Checking Jupiter Swap v1 depth curves &amp; CoinGecko 1h OHLCV across 5 Solana markets...
        </div>
      ) : error ? (
        <ErrorBanner message={error} onRetry={onRetry} />
      ) : matrix && matrix.rows.length > 0 ? (
        <div tabIndex={0} className="overflow-x-auto">
          <table className="depth-matrix w-full text-left text-xs">
            <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Asset</th>
                <th className="py-2 pr-3 text-right">Pool TVL</th>
                <th className="py-2 pr-3 text-right">Spot Ref</th>
                <th className="py-2 pr-3 text-right">1× Impact</th>
                <th className="py-2 pr-3 text-right">Modeled TWAP</th>
                <th className="py-2 pr-3 text-right">Advantage vs 1×</th>
                <th className="py-2 pr-3 text-right">90% Drift Cone</th>
                <th className="py-2 text-right">Fillability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tq-border tnum">
              {matrix.rows.map((r) => (
                <tr
                  key={r.mint}
                  onClick={() => onSelectRow(r.mint, r.poolAddress)}
                  className={`cursor-pointer hover:bg-tq-elevated/60 ${
                    activeMint === r.mint ? 'bg-tq-accent-soft' : ''
                  }`}
                >
                  <td className="py-2 pr-3 text-tq-muted">{r.rank}</td>
                  <td className="py-2 pr-3 font-sans">
                    <div className="flex items-center gap-1.5">
                      <button type="button" aria-pressed={activeMint === r.mint} className="min-h-11 font-semibold text-tq-ink-strong lg:min-h-0">{r.symbol}</button>
                      <span className="hidden sm:inline rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-muted">
                        {r.badge}
                      </span>
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-ink">{fmtUsd(r.reserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-tq-ink">{r.referencePriceUsd === null ? 'N/A' : fmtPrice(r.referencePriceUsd)}</td>
                  <td
                    className={`py-2 pr-3 text-right font-semibold ${
                      r.singleClipImpactBps === null || r.status === 'UNROUTABLE' || r.singleClipImpactBps >= 5_000
                        ? 'text-tq-neg'
                        : r.singleClipImpactBps < 25
                          ? 'text-tq-pos'
                          : r.singleClipImpactBps < 75
                            ? 'text-tq-warn'
                            : 'text-tq-neg'
                    }`}
                  >
                    {r.singleClipImpactBps === null || r.status === 'UNROUTABLE'
                      ? r.unavailableReason ?? 'UNROUTABLE'
                      : `${fmtNum(r.singleClipImpactBps, 1)} bps`}
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-info">
                    {r.optimalTwapImpactBps === null
                      ? r.unavailableReason ? 'N/A' : 'UNROUTABLE'
                      : `${r.optimalSlices}× (${fmtNum(r.optimalTwapImpactBps, 1)} bps)`}
                  </td>
                  <td className={`py-2 pr-3 text-right ${r.savingsUsd !== null && r.savingsUsd < 0 ? 'text-tq-neg' : 'text-tq-pos'}`}>
                    {comparisonAvailable(r) ? fmtUsd(r.savingsUsd) : 'N/A'}
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap text-tq-warn">
                    {r.optimalTwapImpactBps === null ? '—' : r.almgrenDrift90Usd > 0 ? `±${fmtUsd(r.almgrenDrift90Usd)}` : '$0.00'}
                    {r.optimalSlices > 1 && r.optimalTwapImpactBps !== null && (
                      <div className="text-[10px]">{volatilityBasis(r.hourlyVolSource)}</div>
                    )}
                  </td>
                  <td className="py-2 text-right font-sans">
                    <span
                      className={`whitespace-nowrap rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] font-semibold ${
                        r.fillabilityTier === 'INSTITUTIONAL_DEEP'
                          ? 'text-tq-pos'
                          : r.fillabilityTier === 'MODERATE_TWAP'
                            ? 'text-tq-warn'
                            : 'text-tq-neg'
                      }`}
                    >
                      {r.unavailableReason || r.fillabilityTier === 'NOT_MEASURED' ? 'NOT MEASURED' : r.fillabilityTier === 'UNROUTABLE'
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
