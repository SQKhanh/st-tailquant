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
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Compass className="h-4 w-4 text-tq-info" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            Empirical Historical LP Path Replay &amp; Efficient Range-Width Frontier
            <QuantTooltip
              label="Empirical Path Replay vs Theoretical LVR"
              summary="Steps actual CoinGecko hourly pair-ratio candles through your exact CLMM band [lower, upper], halting fees and LVR strictly when out of range and charging pool-depth rebalance slippage on boundary crossings."
              formula="Net Frontier APR = Empirical In-Range Fees − Realized Path LVR − Boundary Rebalance Slippage"
            />
          </h3>
        </div>
        {frontier && (
          <span className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold text-tq-pos">
            {frontier.windowLabel} ({frontier.barCount}h) · Frontier Optimal: {frontier.optimalWidthLabel}
          </span>
        )}
      </div>

      {replay && (
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-6 tnum">
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">
              Active [{lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`} / {upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}]
            </div>
            <div className="mt-0.5 text-sm font-semibold text-tq-info">
              {replay.actualTimeInRangePct.toFixed(1)}%
            </div>
            <div className="text-[10px] text-tq-muted">
              OOR {replay.outOfRangeHours.toFixed(0)}h · {replay.rebalanceTriggerCount} crosses
            </div>
          </div>

          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Empirical Fees Earned</div>
            <div className="mt-0.5 text-sm font-semibold text-tq-pos">
              {formatSignedUsd(replay.empiricalFeeEarnedUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">0% when path OOR</div>
          </div>

          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Realized Terminal IL</div>
            <div className={`mt-0.5 text-sm font-semibold ${replay.realizedIlUsd >= -0.01 ? 'text-tq-ink' : 'text-tq-neg'}`}>
              {formatSignedUsd(replay.realizedIlUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              Path {replay.terminalPriceRatio.toFixed(2)}x vs Init HODL
            </div>
          </div>

          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Rebalance Cost</div>
            <div className="mt-0.5 text-sm font-semibold text-tq-warn">
              -{fmtUsd(replay.rebalanceSlippageCostUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              LVR {fmtUsd(replay.empiricalLvrBleedUsd)}
            </div>
          </div>

          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Init-Comp HODL</div>
            <div className="mt-0.5 text-sm font-semibold text-tq-ink">
              {fmtUsd(replay.initialHodlValueUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              End Principal {fmtUsd(replay.finalClmmPrincipalUsd)}
            </div>
          </div>

          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Net vs Init HODL</div>
            <div className={`mt-0.5 text-sm font-semibold ${replay.netVsInitialHodlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
              {formatSignedUsd(replay.netVsInitialHodlUsd)}
            </div>
            <div className="text-[10px] text-tq-muted">
              {fmtPct(replay.netEmpiricalReturnPct)} path return
            </div>
          </div>
        </div>
      )}

      {frontier && frontier.rows.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="rounded border border-tq-border bg-tq-surface-alt p-3 lg:col-span-5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-tq-muted">
              <Layers className="h-3.5 w-3.5 text-tq-info" />
              Range-Width Net Carry Frontier (Ann. %)
            </div>
            <svg viewBox="0 0 320 148" className="h-36 w-full" role="img" aria-label="CLMM Efficient Range-Width Frontier Chart">
              <line x1="68" y1="10" x2="68" y2="132" stroke="var(--tq-chart-axis)" strokeWidth="1" />
              {frontier.rows.map((row, idx) => {
                const y = 16 + idx * 24;
                const barWidth = Math.max(4, Math.min(188, (Math.abs(row.netFrontierAprPct) / maxAbsApr) * 175));
                const isPos = row.netFrontierAprPct >= 0;
                const barColor = row.isOptimal ? 'var(--tq-pos)' : isPos ? 'var(--tq-info)' : 'var(--tq-neg)';
                return (
                  <g key={row.widthLabel}>
                    <text x="4" y={y + 11} fontSize="9.5" fill="var(--tq-muted)">
                      {row.widthLabel}
                    </text>
                    <rect x={72} y={y + 1} width={barWidth} height={14} rx="2" fill={barColor} fillOpacity="0.88" />
                    <text
                      x={Math.min(316, 76 + barWidth)}
                      y={y + 11}
                      fontSize="9.5"
                      fontWeight={row.isOptimal ? '700' : '500'}
                      fill={row.isOptimal ? 'var(--tq-pos)' : 'var(--tq-ink)'}
                    >
                      {fmtPct(row.netFrontierAprPct)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="min-w-0 overflow-x-auto rounded border border-tq-border bg-tq-surface-alt p-2.5 lg:col-span-7">
            <table className="w-full text-left text-[11px] tnum">
              <thead className="border-b border-tq-border text-[10px] font-medium text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-2">Band Width</th>
                  <th className="py-1.5 pr-2 text-right">In-Range</th>
                  <th className="hidden py-1.5 pr-2 text-right sm:table-cell">Crosses</th>
                  <th className="hidden py-1.5 pr-2 text-right md:table-cell">Fee APR</th>
                  <th className="hidden py-1.5 pr-2 text-right sm:table-cell">LVR + Rebal</th>
                  <th className="py-1.5 pr-2 text-right">Net Frontier</th>
                  {onApplyPresetWidth && <th className="py-1.5 text-right">Apply</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border">
                {frontier.rows.map((row) => {
                  const lPct = Math.round((row.lowerRatio - 1) * 100);
                  const uPct = Math.round((row.upperRatio - 1) * 100);
                  return (
                    <tr key={row.widthLabel} className={row.isOptimal ? 'bg-tq-accent-soft' : ''}>
                      <td className="py-1.5 pr-2 font-sans font-semibold text-tq-ink">
                        {row.widthLabel}
                        {row.isOptimal && (
                          <span className="ml-1.5 rounded border border-tq-accent px-1 py-0.5 text-[9px] text-tq-accent">
                            OPTIMAL
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">{row.timeInRangePct.toFixed(1)}%</td>
                      <td className="hidden py-1.5 pr-2 text-right text-tq-muted sm:table-cell">{row.rebalanceTriggers}</td>
                      <td className="hidden py-1.5 pr-2 text-right text-tq-pos md:table-cell">{row.feeAprPct.toFixed(1)}%</td>
                      <td className="hidden py-1.5 pr-2 text-right text-tq-neg sm:table-cell">
                        {fmtNegPct(row.lvrBleedAprPct + row.rebalanceCostAprPct)}
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-semibold ${row.netFrontierAprPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                        {fmtPct(row.netFrontierAprPct)}
                      </td>
                      {onApplyPresetWidth && (
                        <td className="py-1 text-right">
                          <button
                            type="button"
                            onClick={() => onApplyPresetWidth(Math.max(-99, lPct), Math.min(200, uPct))}
                            className="min-h-[44px] rounded border border-tq-border bg-tq-surface px-2 py-0.5 text-[10px] font-medium text-tq-accent hover:border-tq-accent lg:min-h-0"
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
