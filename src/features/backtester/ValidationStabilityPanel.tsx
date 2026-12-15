'use client';

import React from 'react';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  ParameterSensitivitySummary,
  WalkForwardValidationReport,
} from '@/domain/backtest/types';
import { fmtNum, fmtPct } from '@/domain/shared/format';

function verdictTextColor(risk: WalkForwardValidationReport['overfitRisk']) {
  if (risk === 'N_A') return 'text-tq-muted';
  if (risk === 'HIGH_OVERFIT') return 'text-tq-neg';
  if (risk === 'MODERATE') return 'text-tq-warn';
  return 'text-tq-pos';
}

function fragilityTextColor(status: ParameterSensitivitySummary['fragilityStatus']) {
  if (status === 'N_A') return 'text-tq-muted';
  if (status === 'FRAGILE' || status === 'UNPROFITABLE') return 'text-tq-neg';
  if (status === 'MODERATE') return 'text-tq-warn';
  return 'text-tq-pos';
}

function ValidationWindow({ label, bars, trades, net, sharpe }: {
  label: string; bars: number; trades: number | null; net: number | null; sharpe: number | null;
}) {
  return (
    <div className="p-2.5 sm:col-span-4 tnum">
      <div className="text-[11px] font-medium text-tq-muted">{label} ({bars} bars)</div>
      <div className={`mt-1 text-sm font-semibold ${net === null || net === 0 ? 'text-tq-ink' : net > 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
        {trades === 0 ? 'No trades' : fmtPct(net)}
      </div>
      <div className="text-[10px] text-tq-muted">
        Sharpe {fmtNum(sharpe)} · {trades} {trades === 1 ? 'trade' : 'trades'}
      </div>
    </div>
  );
}

export function ValidationStabilityPanel({
  walkForward,
  sensitivity,
  liquidityNote,
}: {
  walkForward: WalkForwardValidationReport;
  sensitivity: ParameterSensitivitySummary;
  liquidityNote?: string;
}) {
  const traded = sensitivity.cells.filter(c => c.tradeCount > 0).length;
  const badge = walkForward.status === 'insufficient' ? 'Insufficient history'
    : !walkForward.isValid ? 'Validation unavailable'
    : walkForward.overfitRisk === 'N_A' ? 'Risk N/A' : walkForward.overfitRisk;
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <ShieldCheck className="h-4 w-4 text-tq-accent" />
            Walk-Forward Validation (60% IS / 40% OOS)
            <QuantTooltip
              label="Walk-Forward IS vs OOS Degradation"
              summary="From 30 usable bars, test the rule independently on the first 60% and the remaining bars. Risk requires trades in both windows. Sharpe drift also requires absolute in-sample Sharpe of at least 0.1."
              formula="Drift (%) = 100 × (Sharpe_OOS − Sharpe_IS) / |Sharpe_IS|"
            />
          </h3>
          <span
            className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${verdictTextColor(
              walkForward.overfitRisk
            )}`}
          >
            {badge}
          </span>
        </div>

        {!walkForward.isValid ? (
          <div className="rounded border border-dashed border-tq-border bg-tq-surface-alt p-3.5 text-xs text-tq-ink">
            {walkForward.reason}
          </div>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-tq-border rounded border border-tq-border bg-tq-surface-alt sm:grid-cols-12 sm:divide-x sm:divide-y-0">
            <ValidationWindow label="In-Sample" bars={walkForward.isBarCount} trades={walkForward.isTradeCount}
              net={walkForward.isNetReturnPct} sharpe={walkForward.isSharpeRatio} />
            <ValidationWindow label="Out-of-Sample" bars={walkForward.oosBarCount} trades={walkForward.oosTradeCount}
              net={walkForward.oosNetReturnPct} sharpe={walkForward.oosSharpeRatio} />
            <div className="p-2.5 sm:col-span-4 tnum">
              <div className="text-[11px] font-medium text-tq-muted">Sharpe Drift</div>
              <div className={`mt-1 text-sm font-semibold ${walkForward.sharpeDegradationPct === null
                ? 'text-tq-ink' : walkForward.sharpeDegradationPct >= -35 ? 'text-tq-info' : 'text-tq-neg'}`}>
                {walkForward.sharpeDegradationNote || fmtPct(walkForward.sharpeDegradationPct)}
              </div>
              <div className="text-[10px] text-tq-muted">IS → OOS</div>
            </div>
          </div>
        )}

        {liquidityNote && (
          <div className="mt-2.5 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-[11px] text-tq-muted">
            Liquidity Model Boundary: <span className="text-tq-ink">{liquidityNote}</span>
          </div>
        )}
      </div>

      <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <SlidersHorizontal className="h-4 w-4 text-tq-info" />
            {sensitivity.notApplicable
              ? '3×3 OOS Parameter Sensitivity (N/A)'
              : sensitivity.positiveOosCount === null
                ? `3×3 OOS Parameter Sensitivity (${traded}/9 traded)`
                : `3×3 OOS Parameter Sensitivity (${sensitivity.positiveOosCount}/9 Positive)`}
            <QuantTooltip
              label="Parameter Neighborhood Stability Grid"
              summary="Tests nine variations on the held-out window. Only a grid in which all nine variations traded receives a stability grade."
              formula="Stability = OOS_Positive_Neighbors / 9"
            />
          </h3>
          <span
            className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${fragilityTextColor(
              sensitivity.fragilityStatus
            )}`}
          >
            {sensitivity.fragilityStatus === 'N_A'
              ? 'N/A'
              : sensitivity.fragilityStatus === 'UNPROFITABLE'
                ? `UNPROFITABLE (${sensitivity.positiveOosCount}/9)`
                : `${sensitivity.fragilityStatus} · ${sensitivity.stabilityScorePct}%`}
          </span>
        </div>

        {sensitivity.notApplicable ? (
          <div className="rounded border border-dashed border-tq-border bg-tq-surface-alt p-3.5 text-xs text-tq-ink">
            {sensitivity.notApplicableReason}
          </div>
        ) : (
          <>
            <div className="mb-2 tnum text-[11px] text-tq-muted">
              {sensitivity.gridAxisLabel} · {sensitivity.medianOosReturnPct === null
                ? 'No grade: all nine variations must trade.'
                : 'Median OOS: ' + fmtPct(sensitivity.medianOosReturnPct)}
            </div>

            <div className="grid grid-cols-1 divide-y divide-tq-border rounded border border-tq-border bg-tq-surface-alt sm:grid-cols-12 sm:divide-x sm:divide-y tnum">
              {sensitivity.cells.map((cell) => (
                <div
                  key={cell.label}
                  className={`p-2 sm:col-span-4 ${
                    cell.isChampion ? 'bg-tq-accent-soft' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-tq-ink">{cell.label}</span>
                    {cell.isChampion && <span className="text-[9px] font-semibold text-tq-accent">ACTIVE</span>}
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-semibold ${
                      cell.oosNetReturnPct === null || cell.oosNetReturnPct === 0 ? 'text-tq-ink' : cell.oosNetReturnPct > 0 ? 'text-tq-pos' : 'text-tq-neg'
                    }`}
                  >
                    {cell.tradeCount === 0 ? 'No trades' : fmtPct(cell.oosNetReturnPct)}
                  </div>
                  <div className="text-[10px] text-tq-muted">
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
