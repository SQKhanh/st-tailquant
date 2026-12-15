'use client';

import React from 'react';
import { Clock } from 'lucide-react';
import { ExecutionFrontierChart } from '@/components/charts/ExecutionFrontierChart';
import { SlippageCurveChart } from '@/components/charts/SlippageCurveChart';
import type {
  ExecutionPacingSummary,
  ExitLadderRow,
  SlippageTierPoint,
} from '@/domain/execution/types';
import { volatilityBasis } from '@/features/shared/executionEvidence';
import { fmtUsd } from '@/domain/shared/format';

export function ExitLadderPanel({
  curve,
  exitLadder,
  pacing,
  optimalSlices,
  orderUsd,
  direction,
}: {
  curve: SlippageTierPoint[];
  exitLadder: ExitLadderRow[];
  pacing: ExecutionPacingSummary;
  optimalSlices: number;
  orderUsd: number;
  direction: 'buy' | 'sell';
}) {
  const unroutableTiers = curve.filter((c) => c.unroutable || c.slippageBps === null || c.error);

  return (
    <div className="space-y-3">
      {unroutableTiers.length > 0 && (
        <div
          role="status"
          className="rounded border border-tq-border border-l-2 border-l-[var(--tq-warn)] bg-tq-surface px-3.5 py-2 text-xs text-tq-ink"
        >
          <strong className="text-tq-warn">Incomplete quotes:</strong> No verified quote at{' '}
          {unroutableTiers.map((t) => fmtUsd(t.orderUsd, true)).join(', ')}. TWAP skips missing quotes. This does not prove a lack of liquidity.
        </div>
      )}

      <div className="grid grid-cols-1 divide-y divide-tq-border rounded-md border border-tq-border bg-tq-surface lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <SlippageCurveChart tiers={curve} />
        <ExecutionFrontierChart rows={exitLadder} />
      </div>

      <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <Clock className="h-3.5 w-3.5 text-tq-warn" />
            {direction === 'sell' ? 'Exit' : 'Accumulation'} Ladder &amp; Modeled hourly TWAP replay ({fmtUsd(orderUsd, true)})
          </h3>
          <div className="flex flex-wrap gap-1.5 tnum text-[10px]">
            {pacing.participationPacing.map((cap) => (
              <span
                key={cap.capPct}
                className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-tq-ink"
              >
                {cap.capPct}% Vol Cap: {cap.durationLabel}
              </span>
            ))}
          </div>
        </div>

        <p className="mb-2 text-[11px] text-tq-muted">
          Replay compares equal-dollar buys or equal-token sells at historical closes, holding impact fixed.
          Only consecutive hours count; ties are not wins. Drift uses {pacing.hourlyVolPct.toFixed(2)}% hourly volatility ({volatilityBasis(pacing.hourlyVolSource)}).
        </p>
        <div tabIndex={0} className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
              <tr>
                <th className="py-2 pr-3">Schedule</th>
                <th className="py-2 pr-3 text-right">Clip Size</th>
                <th className="py-2 pr-3 text-right">Est. Slippage</th>
                <th className="py-2 pr-3 text-right">Slippage Cost</th>
                <th className="py-2 pr-3 text-right">Advantage vs 1×</th>
                <th className="py-2 pr-3 text-right">90% Drift (±$)</th>
                <th className="py-2 pr-3 text-right">Replay Win %</th>
                <th className="py-2 text-right">Route</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tq-border tnum">
              {exitLadder.map((row) => {
                const isOptimal = row.clips === optimalSlices && row.clips > 1 && !row.unroutable;
                const isExhausted = row.estimatedSlippageBps !== null && row.estimatedSlippageBps >= 5_000;
                return (
                  <tr key={row.clips} className={isOptimal ? 'bg-tq-accent-soft' : 'hover:bg-tq-elevated/40'}>
                    <td className="py-2 pr-3 font-sans font-medium text-tq-ink">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.label}</span>
                        {isOptimal && (
                          <span className="rounded border border-tq-accent px-1.5 py-0.5 text-[9px] font-semibold text-tq-accent">
                            MODELED SPLIT
                          </span>
                        )}
                        {isExhausted && (
                          <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[9px] font-semibold text-tq-neg">
                            LIQUIDITY EXHAUSTED (&gt;50% impact)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-ink">{fmtUsd(row.clipSizeUsd)}</td>
                    <td
                      className={`py-2 pr-3 text-right ${
                        row.unroutable || row.estimatedSlippageBps === null ? 'font-semibold text-tq-neg' : 'text-tq-info'
                      }`}
                    >
                      {row.unroutable || row.estimatedSlippageBps === null
                        ? 'Unavailable'
                        : `${row.estimatedSlippageBps.toFixed(1)} bps`}
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-warn">
                      {row.unroutable || row.estimatedSlippageBps === null ? '—' : fmtUsd(row.totalSlippageCostUsd)}
                    </td>
                    <td className={`py-2 pr-3 text-right ${(row.savingsVsSingleClipUsd ?? 0) < 0 ? 'text-tq-neg' : 'text-tq-pos'}`}>
                      {row.unroutable || row.savingsVsSingleClipUsd === null ? 'N/A' : fmtUsd(row.savingsVsSingleClipUsd)}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap text-tq-ink">
                      {row.unroutable ? 'N/A' : row.almgrenDrift90Usd > 0 ? `±${fmtUsd(row.almgrenDrift90Usd)}` : '$0.00'}
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-ink">
                      {row.unroutable || row.estimatedSlippageBps === null
                        ? 'N/A'
                        : row.historicalReplayWinRatePct !== null
                          ? `${row.historicalReplayWinRatePct.toFixed(0)}% (${row.historicalReplaySampleCount})`
                          : row.clips > 1
                            ? 'N/A'
                            : 'Single clip'}
                    </td>
                    <td className="py-2 text-right font-sans text-[10px] text-tq-muted">
                      {row.unroutable ? '—' : row.hasLiveJupiterQuote ? row.routeLabels.slice(0, 2).join(', ') || 'Jupiter' : 'Estimated'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
