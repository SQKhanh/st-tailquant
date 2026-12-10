'use client';

import React from 'react';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  ParameterSensitivitySummary,
  WalkForwardValidationReport,
} from '@/domain/backtest/types';
import { fmtNum, fmtPct } from '@/domain/shared/format';

export function ValidationStabilityPanel({
  walkForward,
  sensitivity,
  liquidityNote,
}: {
  walkForward: WalkForwardValidationReport;
  sensitivity: ParameterSensitivitySummary;
  liquidityNote?: string;
}) {
  const wfBadgeCls =
    walkForward.overfitRisk === 'N_A'
      ? 'border-slate-500/40 bg-slate-500/15 text-slate-300'
      : walkForward.overfitRisk === 'HIGH_OVERFIT'
        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
        : walkForward.overfitRisk === 'MODERATE'
          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

  const fragBadgeCls =
    sensitivity.fragilityStatus === 'N_A'
      ? 'border-slate-500/40 bg-slate-500/15 text-slate-300'
      : sensitivity.fragilityStatus === 'FRAGILE' || sensitivity.fragilityStatus === 'UNPROFITABLE'
        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
        : sensitivity.fragilityStatus === 'MODERATE'
          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Walk-Forward Validation (60% IS / 40% OOS)
            <QuantTooltip
              label="Walk-Forward IS vs OOS Degradation"
              summary="Evaluates the exact same rule chronologically on the first 60% In-Sample bars vs unseen final 40% Out-of-Sample bars to flag data-snooped overfitting."
              formula="Overfit_Gap = (Sharpe_OOS − Sharpe_IS) / max(0.25, |Sharpe_IS|)"
            />
          </h3>
          <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${wfBadgeCls}`}>
            {walkForward.overfitRisk === 'N_A' ? 'N/A (0 OOS TRADES)' : walkForward.overfitRisk}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 font-mono-num">
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">
              In-Sample ({walkForward.isBarCount} bars)
            </div>
            <div className={`mt-1 text-sm font-semibold ${walkForward.isNetReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtPct(walkForward.isNetReturnPct)}
            </div>
            <div className="text-[10px] text-slate-400">Sharpe {fmtNum(walkForward.isSharpeRatio)}</div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">
              Out-of-Sample ({walkForward.oosBarCount} bars)
            </div>
            <div className={`mt-1 text-sm font-semibold ${walkForward.oosNetReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtPct(walkForward.oosNetReturnPct)}
            </div>
            <div className="text-[10px] text-slate-400">Sharpe {fmtNum(walkForward.oosSharpeRatio)}</div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Sharpe Drift</div>
            <div
              className={`mt-1 text-sm font-semibold ${
                walkForward.sharpeDegradationNote
                  ? 'text-slate-300'
                  : walkForward.sharpeDegradationPct >= -35
                    ? 'text-cyan-300'
                    : 'text-rose-400'
              }`}
            >
              {walkForward.sharpeDegradationNote || fmtPct(walkForward.sharpeDegradationPct)}
            </div>
            <div className="text-[10px] text-slate-500">IS → Unseen OOS</div>
          </div>
        </div>

        {liquidityNote && (
          <div className="mt-2.5 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-[11px] text-slate-400">
            Liquidity Model Boundary: <span className="text-slate-300">{liquidityNote}</span>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <SlidersHorizontal className="h-4 w-4 text-cyan-400" />
            {sensitivity.notApplicable
              ? '3×3 OOS Parameter Sensitivity (N/A)'
              : `3×3 OOS Parameter Sensitivity (${sensitivity.positiveOosCount}/9 Positive)`}
            <QuantTooltip
              label="Parameter Neighborhood Stability Grid"
              summary="Evaluates 9 nearby threshold variations on unseen OOS data to separate flat robust plateaus from brittle cliff-edge spikes."
              formula="Stability = OOS_Positive_Neighbors / 9"
            />
          </h3>
          <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${fragBadgeCls}`}>
            {sensitivity.notApplicable
              ? 'N/A · BENCHMARK'
              : sensitivity.fragilityStatus === 'UNPROFITABLE'
                ? `UNPROFITABLE (${sensitivity.positiveOosCount}/9)`
                : `${sensitivity.fragilityStatus} · ${sensitivity.stabilityScorePct}%`}
          </span>
        </div>

        {sensitivity.notApplicable ? (
          <div className="rounded-lg border border-dashed border-tq-border bg-tq-surface-alt p-4 text-xs text-slate-300">
            {sensitivity.notApplicableReason ||
              'N/A — Buy & Hold Benchmark does not use Stop-Loss or Position-Sizing parameters'}
          </div>
        ) : (
          <>
            <div className="mb-2 font-mono-num text-[10px] text-slate-400">
              {sensitivity.gridAxisLabel} · Median OOS: {fmtPct(sensitivity.medianOosReturnPct)}
            </div>

            <div className="grid grid-cols-3 gap-1.5 font-mono-num">
              {sensitivity.cells.map((cell) => (
                <div
                  key={cell.label}
                  className={`rounded border p-2 ${
                    cell.isChampion
                      ? 'border-cyan-500/60 bg-cyan-500/10'
                      : 'border-tq-border bg-tq-surface-alt'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-slate-200">{cell.label}</span>
                    {cell.isChampion && <span className="text-[9px] text-cyan-300">ACTIVE</span>}
                  </div>
                  <div className={`mt-0.5 text-xs font-semibold ${cell.oosNetReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {fmtPct(cell.oosNetReturnPct)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    SR {fmtNum(cell.oosSharpeRatio)} · OOS {cell.tradeCount}t
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
