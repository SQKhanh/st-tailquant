'use client';

import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPct, fmtUsd } from '@/domain/shared/format';

export function CohortBreakdownTable({
  basket,
  timeframe,
  onSelectPool,
  onRemoveCustomPool,
  onInspectLp,
  onAuditExecution,
}: {
  basket: BasketBacktestResult;
  timeframe: string;
  onSelectPool: (addr: string) => void;
  onRemoveCustomPool: (addr: string) => void;
  onInspectLp?: (mint: string) => void;
  onAuditExecution?: (mint: string, pool: string) => void;
}) {
  return (
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-tq-ink">
          Pool-Level Cohort Breakdown ({basket.poolCount} Pools · {timeframe})
        </h3>
        <span className="text-[11px] text-tq-muted">
          Survivors {basket.survivorCount} · Delisted/Collapsed {basket.distressedCount}
          {basket.cohortMeta?.skippedShortHistoryPools?.length
            ? ` · ${basket.cohortMeta.skippedShortHistoryPools.length} <6-bar pool omitted`
            : ''}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
            <tr>
              <th className="py-2 pr-3">Pool &amp; DEX</th>
              <th className="py-2 pr-3">Source</th>
              <th className="py-2 pr-3 text-right">TVL</th>
              <th className="py-2 pr-3 text-right">Asset Return</th>
              <th className="py-2 pr-3 text-right">Strat Gross</th>
              <th className="py-2 pr-3 text-right">Drag</th>
              <th className="py-2 pr-3 text-right">Strat Net</th>
              <th className="py-2 pr-3 text-right">Max DD</th>
              <th className="py-2 pr-3 text-right">Cohort Status</th>
              <th className="py-2 text-right">Desk Handoff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tq-border tnum">
            {basket.runs.map((r) => (
              <tr key={r.poolAddress} className="hover:bg-tq-elevated/50">
                <td className="py-2 pr-3 font-sans font-medium text-tq-ink">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectPool(r.poolAddress)}
                      className="min-h-[44px] text-left hover:text-tq-accent lg:min-h-0"
                    >
                      {r.poolName} <span className="text-[10px] text-tq-muted">({r.dex})</span>
                    </button>
                    {r.isCustomInjected && (
                      <span className="inline-flex items-center gap-1 rounded border border-tq-accent bg-tq-accent-soft px-1.5 py-0.5 text-[9px] font-semibold text-tq-accent">
                        INJECTED
                        <button
                          type="button"
                          onClick={() => onRemoveCustomPool(r.poolAddress)}
                          aria-label={`Remove ${r.poolName}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-tq-neg lg:min-h-0 lg:min-w-0"
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2 pr-3 font-sans">
                  <span
                    className={`rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] ${
                      r.category === 'bluechip'
                        ? 'text-tq-info'
                        : r.category === 'trending'
                          ? 'text-tq-warn'
                          : r.category === 'delisted_dead'
                            ? 'text-tq-neg'
                            : 'text-tq-muted'
                    }`}
                  >
                    {r.category === 'delisted_dead' ? 'inactive_src' : r.category}
                  </span>
                </td>
                <td className="py-2 pr-3 text-right text-tq-ink">{fmtUsd(r.reserveUsd, true)}</td>
                <td className={`py-2 pr-3 text-right ${r.underlyingReturnPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                  {fmtPct(r.underlyingReturnPct)}
                </td>
                <td className="py-2 pr-3 text-right text-tq-ink">{fmtPct(r.grossReturnPct)}</td>
                <td className="py-2 pr-3 text-right text-tq-warn">
                  {Math.abs(r.costDragPct) < 0.005 ? '0.00%' : `-${Math.abs(r.costDragPct).toFixed(2)}%`}
                </td>
                <td className={`py-2 pr-3 text-right font-semibold ${r.netReturnPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                  {fmtPct(r.netReturnPct)}
                </td>
                <td className="py-2 pr-3 text-right text-tq-neg">
                  {Math.abs(r.maxDrawdownPct) < 0.005 ? '0.00%' : `-${Math.abs(r.maxDrawdownPct).toFixed(2)}%`}
                </td>
                <td className="py-2 pr-3 text-right font-sans">
                  {r.cohortStatus === 'DEAD_DELISTED' ? (
                    <span className="inline-flex items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] font-semibold text-tq-neg">
                      <ShieldAlert className="h-3 w-3" /> DEAD / DELISTED
                    </span>
                  ) : r.cohortStatus === 'DRAWDOWN_COLLAPSED' ? (
                    <span className="inline-flex items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] font-semibold text-tq-warn">
                      <ShieldAlert className="h-3 w-3" /> COLLAPSED
                    </span>
                  ) : (
                    <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-pos">
                      SURVIVOR
                    </span>
                  )}
                </td>
                <td className="py-2 text-right font-sans">
                  <div className="inline-flex items-center justify-end gap-1">
                    {onInspectLp && r.baseMint && (
                      <button
                        type="button"
                        onClick={() => onInspectLp(r.baseMint!)}
                        className="min-h-[44px] min-w-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[10px] text-tq-info hover:border-tq-accent lg:min-h-0 lg:min-w-0 sm:px-1.5 sm:py-0.5"
                      >
                        LP
                      </button>
                    )}
                    {onAuditExecution && r.baseMint && (
                      <button
                        type="button"
                        onClick={() => onAuditExecution(r.baseMint!, r.poolAddress)}
                        className="min-h-[44px] min-w-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[10px] text-tq-pos hover:border-tq-accent lg:min-h-0 lg:min-w-0 sm:px-1.5 sm:py-0.5"
                      >
                        Exec
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-tq-border bg-tq-surface-alt tnum text-[11px]">
            <tr>
              <td colSpan={3} className="py-2 pr-3 font-sans font-semibold text-tq-warn">
                Survivor-Only Average ({basket.survivorCount} SURVIVOR pools)
              </td>
              <td className="py-2 pr-3 text-right text-tq-warn">{fmtPct(basket.survivorAssetReturnPct)}</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-warn">{fmtPct(basket.survivorOnlyNetReturnPct)}</td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-tq-muted">
                Excludes {basket.distressedCount} dead/collapsed pools
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="py-1.5 pr-3 font-sans font-semibold text-tq-ink">
                Unbiased Cohort Average ({basket.poolCount} pools)
              </td>
              <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPct(basket.unbiasedAssetReturnPct)}</td>
              <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPct(basket.unbiasedGrossReturnPct)}</td>
              <td className="py-1.5 pr-3 text-right text-tq-muted">—</td>
              <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPct(basket.unbiasedNetReturnPct)}</td>
              <td colSpan={3} className="py-1.5 text-right font-sans text-[10px] text-tq-muted">
                Dead pools terminal carry-forward to latest bar
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="py-2 pr-3 font-sans font-bold text-tq-neg">
                Survivorship Illusion Gap (Survivor − Cohort)
              </td>
              <td className="py-2 pr-3 text-right font-bold text-tq-neg">
                {fmtPct(basket.assetSurvivorshipGapPct)}
              </td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right font-bold text-tq-neg">
                {fmtPct(basket.survivorshipBiasGapPct)}
              </td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-tq-neg">
                Exact arithmetic reconciliation
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
