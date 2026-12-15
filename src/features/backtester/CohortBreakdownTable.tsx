'use client';

import { hasComparison } from '@/domain/backtest/comparison';
import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPct, fmtPp, fmtUsd, formatPoolCategoryLabel } from '@/domain/shared/format';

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
    <div className="order-2 min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-tq-ink">
          Pool results ({basket.poolCount} Pools · {timeframe})
        </h3>
        <span className="text-[11px] text-tq-muted">
          {basket.survivorCount} survivors · {basket.distressedCount} distressed
        </span>
      </div>

      <div className="order-last divide-y divide-tq-border lg:hidden">
        {basket.runs.map(r => (
          <details key={r.poolAddress}>
            <summary className="grid min-h-12 cursor-pointer grid-cols-[1fr_auto] items-center gap-2 py-2 text-xs">
              <span className="min-w-0 truncate">▸ {r.poolName}</span>
              <span className="tnum">Net {fmtPct(r.netReturnPct)}</span>
            </summary>
            <p className="text-xs leading-relaxed text-tq-muted">
              {r.cohortStatus.replaceAll('_', ' ')} · {r.dex} · TVL {fmtUsd(r.reserveUsd, true)}
              <br />Asset {fmtPct(r.underlyingReturnPct)} · Gross {fmtPct(r.grossReturnPct)} · Costs {fmtPct(-r.costDragPct)} · Drawdown {fmtPct(-r.maxDrawdownPct)}
              <br />{r.result.barCount} {r.isInactiveSource ? 'token' : 'pool'} bars · {r.result.equityCurve[0]?.iso.slice(0, 10)} to {r.result.equityCurve.at(-1)?.iso.slice(0, 10)}
            </p>
            <div className="flex flex-wrap gap-3 text-xs text-tq-info">
              <button className="min-h-11" onClick={() => onSelectPool(r.poolAddress)}>Audit pool</button>
              {r.baseMint && <button className="min-h-11" onClick={() => onInspectLp?.(r.baseMint!)}>LP Planner</button>}
              {r.baseMint && <button className="min-h-11" onClick={() => onAuditExecution?.(r.baseMint!, r.poolAddress)}>Execution</button>}
            </div>
          </details>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block" tabIndex={0} role="region" aria-label="Pool results">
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
                    <span className="block w-full whitespace-nowrap text-[10px] text-tq-muted">
                      {r.result.barCount} bars · {r.result.equityCurve[0]?.iso.slice(0,10)} – {r.result.equityCurve.at(-1)?.iso.slice(0,10)}
                    </span>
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
                    className={`text-[11px] font-medium ${
                      r.category === 'bluechip'
                        ? 'text-tq-info'
                        : r.category === 'trending'
                          ? 'text-tq-warn'
                          : r.category === 'delisted_dead'
                            ? 'text-tq-neg'
                            : 'text-tq-muted'
                    }`}
                  >
                    {r.isInactiveSource ? 'Token history' : formatPoolCategoryLabel(r.category)}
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
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-tq-neg">
                      <ShieldAlert className="h-3 w-3 shrink-0" /> DEAD / DELISTED
                    </span>
                  ) : r.cohortStatus === 'DRAWDOWN_COLLAPSED' ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-tq-warn">
                      <ShieldAlert className="h-3 w-3 shrink-0" /> COLLAPSED
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-tq-pos">SURVIVOR</span>
                  )}
                </td>
                <td className="py-2 text-right font-sans">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {onInspectLp && r.baseMint && (
                      <button
                        type="button"
                        onClick={() => onInspectLp(r.baseMint!)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-1.5 text-[11px] font-semibold text-tq-info hover:underline lg:min-h-0 lg:min-w-0"
                      >
                        LP
                      </button>
                    )}
                    {onAuditExecution && r.baseMint && (
                      <button
                        type="button"
                        onClick={() => onAuditExecution(r.baseMint!, r.poolAddress)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-1.5 text-[11px] font-semibold text-tq-pos hover:underline lg:min-h-0 lg:min-w-0"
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
              <td className="py-2 pr-3 text-right text-tq-warn">{basket.survivorCount > 0 ? fmtPct(basket.survivorAssetReturnPct) : 'N/A'}</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-warn">{basket.survivorCount > 0 ? fmtPct(basket.survivorOnlyNetReturnPct) : 'N/A'}</td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-tq-muted">
                Excludes {basket.distressedCount} dead/collapsed pools
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="py-1.5 pr-3 font-sans font-semibold text-tq-ink">
                Sample average ({basket.poolCount} pools)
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
                Gap (Survivor − Cohort)
              </td>
              <td className="py-2 pr-3 text-right font-bold text-tq-neg">
                {hasComparison(basket) ? fmtPp(basket.assetSurvivorshipGapPct) : 'N/A'}
              </td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right text-tq-muted">—</td>
              <td className="py-2 pr-3 text-right font-bold text-tq-neg">
                {hasComparison(basket) ? fmtPp(basket.survivorshipBiasGapPct) : 'N/A'}
              </td>
              <td colSpan={3} className="py-2 text-right font-sans text-[10px] text-tq-neg">
                {hasComparison(basket) ? 'Exact arithmetic reconciliation (pp)' : 'Both groups required'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
