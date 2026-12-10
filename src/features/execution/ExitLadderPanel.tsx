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
    <div className="space-y-4">
      {unroutableTiers.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          <strong>Thin Liquidity Notice:</strong> Jupiter returned no viable route at{' '}
          {unroutableTiers.map((t) => fmtUsd(t.orderUsd, true)).join(', ')}. TWAP interpolation skips unroutable notionals.
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SlippageCurveChart tiers={curve} />
        <ExecutionFrontierChart rows={exitLadder} />
      </div>

      <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            {direction === 'sell' ? 'Exit' : 'Accumulation'} Ladder &amp; Historical 168h TWAP Replay ({fmtUsd(orderUsd, true)})
          </h3>
          <div className="flex flex-wrap gap-1.5 font-mono-num text-[10px]">
            {pacing.participationPacing.map((cap) => (
              <span
                key={cap.capPct}
                className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-slate-300"
              >
                {cap.capPct}% Vol Cap: {cap.durationLabel}
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">Schedule</th>
                <th className="py-2 pr-3 text-right">Clip Size</th>
                <th className="py-2 pr-3 text-right">Est. Slippage</th>
                <th className="py-2 pr-3 text-right">Slippage Cost</th>
                <th className="py-2 pr-3 text-right">Savings vs 1×</th>
                <th className="py-2 pr-3 text-right">90% Drift (±$)</th>
                <th className="py-2 pr-3 text-right">Replay Win %</th>
                <th className="py-2 text-right">Route</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono-num">
              {exitLadder.map((row) => {
                const isOptimal = row.clips === optimalSlices && row.clips > 1 && !row.unroutable;
                const isExhausted = row.estimatedSlippageBps !== null && row.estimatedSlippageBps >= 5_000;
                return (
                  <tr key={row.clips} className={isOptimal ? 'bg-emerald-500/10' : 'hover:bg-slate-800/30'}>
                    <td className="py-2 pr-3 font-sans font-medium text-slate-200">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.label}</span>
                        {isOptimal && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                            OPTIMAL
                          </span>
                        )}
                        {isExhausted && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300">
                            LIQUIDITY EXHAUSTED (&gt;50% impact)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">{fmtUsd(row.clipSizeUsd)}</td>
                    <td className={`py-2 pr-3 text-right ${row.unroutable || row.estimatedSlippageBps === null ? 'font-semibold text-rose-400' : 'text-cyan-300'}`}>
                      {row.unroutable || row.estimatedSlippageBps === null
                        ? 'UNROUTABLE'
                        : `${row.estimatedSlippageBps.toFixed(1)} bps`}
                    </td>
                    <td className="py-2 pr-3 text-right text-amber-400">
                      {row.unroutable || row.estimatedSlippageBps === null ? '—' : fmtUsd(row.totalSlippageCostUsd)}
                    </td>
                    <td className="py-2 pr-3 text-right text-emerald-400">
                      {row.unroutable || row.estimatedSlippageBps === null ? '—' : fmtUsd(row.savingsVsSingleClipUsd)}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap text-slate-300">
                      {row.almgrenDrift90Usd > 0.05 ? `±${fmtUsd(row.almgrenDrift90Usd)}` : '$0.00'}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">
                      {row.unroutable || row.estimatedSlippageBps === null
                        ? 'N/A (Unroutable)'
                        : row.historicalReplayWinRatePct !== null
                          ? `${row.historicalReplayWinRatePct.toFixed(0)}% (${row.historicalReplaySampleCount})`
                          : row.clips > 1
                            ? 'N/A'
                            : 'Single clip'}
                    </td>
                    <td className="py-2 text-right font-sans text-[10px] text-slate-400">
                      {row.routeLabels.slice(0, 2).join(', ') || 'Jupiter'}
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
