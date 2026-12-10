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
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Pool-Level Cohort Breakdown ({basket.poolCount} Pools · {timeframe})
        </h3>
        <span className="text-[11px] text-slate-400">
          Survivors {basket.survivorCount} · Delisted/Collapsed {basket.distressedCount}
          {basket.cohortMeta?.skippedShortHistoryPools?.length
            ? ` · ${basket.cohortMeta.skippedShortHistoryPools.length} <6-bar pool omitted`
            : ''}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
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
          <tbody className="divide-y divide-slate-800/70 font-mono-num">
            {basket.runs.map((r) => (
              <tr key={r.poolAddress} className="hover:bg-slate-800/30">
                <td className="py-2 pr-3 font-sans font-medium text-slate-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectPool(r.poolAddress)}
                      className="min-h-[44px] text-left hover:text-emerald-300 lg:min-h-0"
                    >
                      {r.poolName} <span className="text-[10px] text-slate-500">({r.dex})</span>
                    </button>
                    {r.isCustomInjected && (
                      <span className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 font-mono-num text-[9px] font-semibold uppercase text-cyan-300">
                        INJECTED
                        <button
                          type="button"
                          onClick={() => onRemoveCustomPool(r.poolAddress)}
                          aria-label={`Remove ${r.poolName}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-rose-300 lg:min-h-0 lg:min-w-0"
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2 pr-3 font-sans">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      r.category === 'bluechip'
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : r.category === 'trending'
                          ? 'bg-amber-500/15 text-amber-300'
                          : r.category === 'delisted_dead'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-700/60 text-slate-300'
                    }`}
                  >
                    {r.category === 'delisted_dead' ? 'inactive_src' : r.category}
                  </span>
                </td>
                <td className="py-2 pr-3 text-right text-slate-300">{fmtUsd(r.reserveUsd, true)}</td>
                <td className={`py-2 pr-3 text-right ${r.underlyingReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(r.underlyingReturnPct)}
                </td>
                <td className="py-2 pr-3 text-right text-slate-300">{fmtPct(r.grossReturnPct)}</td>
                <td className="py-2 pr-3 text-right text-amber-400">
                  {Math.abs(r.costDragPct) < 0.005 ? '0.00%' : `-${Math.abs(r.costDragPct).toFixed(2)}%`}
                </td>
                <td className={`py-2 pr-3 text-right font-semibold ${r.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(r.netReturnPct)}
                </td>
                <td className="py-2 pr-3 text-right text-rose-400">
                  {Math.abs(r.maxDrawdownPct) < 0.005 ? '0.00%' : `-${Math.abs(r.maxDrawdownPct).toFixed(2)}%`}
                </td>
                <td className="py-2 pr-3 text-right font-sans">
                  {r.cohortStatus === 'DEAD_DELISTED' ? (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                      <ShieldAlert className="h-3 w-3" /> DEAD / DELISTED
                    </span>
                  ) : r.cohortStatus === 'DRAWDOWN_COLLAPSED' ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      <ShieldAlert className="h-3 w-3" /> COLLAPSED
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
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
                        className="min-h-[44px] min-w-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[10px] text-cyan-300 hover:border-cyan-500/50 lg:min-h-0 lg:min-w-0 sm:px-1.5 sm:py-0.5"
                      >
                        LP
                      </button>
                    )}
                    {onAuditExecution && r.baseMint && (
                      <button
                        type="button"
                        onClick={() => onAuditExecution(r.baseMint!, r.poolAddress)}
                        className="min-h-[44px] min-w-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[10px] text-emerald-300 hover:border-emerald-500/50 lg:min-h-0 lg:min-w-0 sm:px-1.5 sm:py-0.5"
                      >
                        Exec
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-tq-border bg-tq-surface-alt font-mono-num text-[11px]">
            <tr>
              <td colSpan={3} className="py-2 pr-3 font-sans font-semibold text-amber-300">
                Survivor-Only Average ({basket.survivorCount} SURVIVOR pools)
              </td>
              <td className="py-2 pr-3 text-right text-amber-300">{fmtPct(basket.survivorAssetReturnPct)}</td>
              <td className="py-2 pr-3 text-right text-slate-500">—</td>
              <td className="py-2 pr-3 text-right text-slate-500">—</td>
              <td className="py-2 pr-3 text-right text-amber-300">{fmtPct(basket.survivorOnlyNetReturnPct)}</td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-slate-400">
                Excludes {basket.distressedCount} dead/collapsed pools
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="py-1.5 pr-3 font-sans font-semibold text-slate-200">
                Unbiased Cohort Average ({basket.poolCount} pools)
              </td>
              <td className="py-1.5 pr-3 text-right text-slate-200">{fmtPct(basket.unbiasedAssetReturnPct)}</td>
              <td className="py-1.5 pr-3 text-right text-slate-300">{fmtPct(basket.unbiasedGrossReturnPct)}</td>
              <td className="py-1.5 pr-3 text-right text-slate-500">—</td>
              <td className="py-1.5 pr-3 text-right text-slate-200">{fmtPct(basket.unbiasedNetReturnPct)}</td>
              <td colSpan={3} className="py-1.5 text-right font-sans text-[10px] text-slate-400">
                Dead pools terminal carry-forward to latest bar
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="py-2 pr-3 font-sans font-bold text-rose-300">
                Survivorship Illusion Gap (Survivor − Cohort)
              </td>
              <td className="py-2 pr-3 text-right font-bold text-rose-300">
                {fmtPct(basket.assetSurvivorshipGapPct)}
              </td>
              <td className="py-2 pr-3 text-right text-slate-500">—</td>
              <td className="py-2 pr-3 text-right text-slate-500">—</td>
              <td className="py-2 pr-3 text-right font-bold text-rose-300">
                {fmtPct(basket.survivorshipBiasGapPct)}
              </td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-rose-300">
                Exact arithmetic reconciliation
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
