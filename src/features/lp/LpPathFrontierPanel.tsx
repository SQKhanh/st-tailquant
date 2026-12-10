'use client';

import React from 'react';
import { Compass, Layers } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  EmpiricalLpPathReplayResult,
  RangeWidthFrontierReport,
} from '@/domain/lp/path-replay';
import { formatSignedUsd, fmtNegPct, fmtPct, fmtUsd } from '@/domain/shared/format';

export function LpPathFrontierPanel({
  replay,
  frontier,
  lowerPct,
  upperPct,
  onApplyPresetWidth,
}: {
  replay: EmpiricalLpPathReplayResult | null;
  frontier: RangeWidthFrontierReport | null;
  lowerPct: number;
  upperPct: number;
  onApplyPresetWidth?: (lowerPct: number, upperPct: number) => void;
}) {
  if (!replay && !frontier) return null;

  const maxAbsApr = frontier
    ? Math.max(10, ...frontier.rows.map((r) => Math.max(Math.abs(r.netFrontierAprPct), r.feeAprPct)))
    : 50;

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Compass className="h-4 w-4 text-cyan-400" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-tq-ink">
            Empirical Historical LP Path Replay &amp; Efficient Range-Width Frontier
            <QuantTooltip
              label="Empirical Path Replay vs Theoretical LVR"
              summary="Steps actual CoinGecko hourly pair-ratio candles through your exact CLMM band [lower, upper], halting fees and LVR strictly when out of range and charging pool-depth rebalance slippage on boundary crossings."
              formula="Net Frontier APR = Empirical In-Range Fees − Realized Path LVR − Boundary Rebalance Slippage"
            />
          </h3>
        </div>
        {frontier && (
          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
            {frontier.windowLabel} ({frontier.barCount}h) · Frontier Optimal: {frontier.optimalWidthLabel}
          </span>
        )}
      </div>

      {replay && (
        <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-6 font-mono-num">
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">
              Active [{lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`} / {upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}]
            </div>
            <div className="mt-0.5 text-sm font-semibold text-cyan-300">
              {replay.actualTimeInRangePct.toFixed(1)}%
            </div>
            <div className="text-[10px] text-tq-muted">
              OOR {replay.outOfRangeHours.toFixed(0)}h · {replay.rebalanceTriggerCount} crosses
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">Empirical Fees Earned</div>
            <div className="mt-0.5 text-sm font-semibold text-emerald-400">
              {formatSignedUsd(replay.empiricalFeeEarnedUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">0% when path OOR</div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">Realized Terminal IL</div>
            <div className={`mt-0.5 text-sm font-semibold ${replay.realizedIlUsd >= -0.01 ? 'text-tq-ink' : 'text-rose-400'}`}>
              {formatSignedUsd(replay.realizedIlUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              Path {replay.terminalPriceRatio.toFixed(2)}x vs Init HODL
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">Rebalance Cost</div>
            <div className="mt-0.5 text-sm font-semibold text-amber-300">
              -{fmtUsd(replay.rebalanceSlippageCostUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              LVR {fmtUsd(replay.empiricalLvrBleedUsd)}
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">Init-Comp HODL</div>
            <div className="mt-0.5 text-sm font-semibold text-tq-ink">
              {fmtUsd(replay.initialHodlValueUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              End Principal {fmtUsd(replay.finalClmmPrincipalUsd)}
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-tq-muted">Net vs Init HODL</div>
            <div className={`mt-0.5 text-sm font-semibold ${replay.netVsInitialHodlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {formatSignedUsd(replay.netVsInitialHodlUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              {fmtPct(replay.netEmpiricalReturnPct)} path return
            </div>
          </div>
        </div>
      )}

      {frontier && frontier.rows.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3 lg:col-span-5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase text-tq-muted">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              Range-Width Net Carry Frontier (Ann. %)
            </div>
            <svg viewBox="0 0 320 148" className="h-36 w-full" role="img" aria-label="CLMM Efficient Range-Width Frontier Chart">
              <line x1="68" y1="10" x2="68" y2="132" stroke="var(--tq-chart-axis)" strokeWidth="1" />
              {frontier.rows.map((row, idx) => {
                const y = 16 + idx * 24;
                const val = row.netFrontierAprPct;
                const zeroX = 168;
                const barW = Math.min(130, (Math.abs(val) / maxAbsApr) * 124);
                const x = val >= 0 ? zeroX : zeroX - barW;
                const fill = row.isOptimal
                  ? 'var(--tq-pos)'
                  : val >= 0
                    ? 'var(--tq-info)'
                    : 'var(--tq-neg)';
                return (
                  <g key={row.widthLabel}>
                    <text x="4" y={y + 11} fill="var(--tq-ink-muted)" fontSize="10" fontFamily="monospace">
                      {row.widthLabel}
                    </text>
                    <line x1={zeroX} y1="8" x2={zeroX} y2="134" stroke="var(--tq-chart-grid)" strokeDasharray="2 2" />
                    <rect x={x} y={y} width={Math.max(2, barW)} height="14" rx="2" fill={fill} opacity="0.88" />
                    <text
                      x={val >= 0 ? zeroX + barW + 4 : Math.max(72, x - 38)}
                      y={y + 11}
                      fill="var(--tq-ink)"
                      fontSize="9.5"
                      fontFamily="monospace"
                    >
                      {val >= 0 ? `+${val.toFixed(0)}%` : `${val.toFixed(0)}%`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="space-y-2 sm:hidden">
            {frontier.rows.map((row) => {
              const lPct = Math.round((row.lowerRatio - 1) * 100);
              const uPct = Math.round((row.upperRatio - 1) * 100);
              return (
                <div
                  key={row.widthLabel}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 font-mono-num text-[11px] ${
                    row.isOptimal
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-tq-border bg-tq-surface-alt'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1 font-sans font-semibold text-tq-ink">
                      <span>{row.widthLabel}</span>
                      {row.isOptimal && (
                        <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300">
                          OPTIMAL
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] text-tq-muted">
                      In {row.timeInRangePct.toFixed(0)}% · Fee {row.feeAprPct.toFixed(1)}% · Net{' '}
                      <span className={row.netFrontierAprPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {fmtPct(row.netFrontierAprPct)}
                      </span>
                    </div>
                  </div>
                  {onApplyPresetWidth && (
                    <button
                      type="button"
                      onClick={() => onApplyPresetWidth(Math.max(-99, lPct), Math.min(200, uPct))}
                      className="min-h-[44px] shrink-0 rounded border border-tq-border bg-tq-surface px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-500/50"
                    >
                      Apply
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto sm:block lg:col-span-7">
            <table className="w-full text-left font-mono-num text-xs">
              <thead className="border-b border-tq-border text-[10px] uppercase text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-2">Width</th>
                  <th className="py-1.5 pr-2 text-right">In-Range</th>
                  <th className="py-1.5 pr-2 text-right">Crosses</th>
                  <th className="py-1.5 pr-2 text-right">Fee APR</th>
                  <th className="py-1.5 pr-2 text-right">LVR+Rebal</th>
                  <th className="py-1.5 pr-2 text-right">Net APR</th>
                  {onApplyPresetWidth && <th className="py-1.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border/60">
                {frontier.rows.map((row) => {
                  const lPct = Math.round((row.lowerRatio - 1) * 100);
                  const uPct = Math.round((row.upperRatio - 1) * 100);
                  return (
                    <tr key={row.widthLabel} className={row.isOptimal ? 'bg-emerald-500/10' : ''}>
                      <td className="py-1.5 pr-2 font-sans font-semibold text-tq-ink">
                        {row.widthLabel}
                        {row.isOptimal && (
                          <span className="ml-1.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300">
                            OPTIMAL
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">{row.timeInRangePct.toFixed(1)}%</td>
                      <td className="py-1.5 pr-2 text-right text-tq-muted">{row.rebalanceTriggers}</td>
                      <td className="py-1.5 pr-2 text-right text-emerald-400">{row.feeAprPct.toFixed(1)}%</td>
                      <td className="py-1.5 pr-2 text-right text-rose-400">
                        {fmtNegPct(row.lvrBleedAprPct + row.rebalanceCostAprPct)}
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-semibold ${row.netFrontierAprPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {fmtPct(row.netFrontierAprPct)}
                      </td>
                      {onApplyPresetWidth && (
                        <td className="py-1 text-right">
                          <button
                            type="button"
                            onClick={() => onApplyPresetWidth(Math.max(-99, lPct), Math.min(200, uPct))}
                            className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-[10px] text-cyan-300 hover:border-cyan-500/50 lg:min-h-0"
                          >
                            Apply
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
