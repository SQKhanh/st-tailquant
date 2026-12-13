'use client';

import React from 'react';
import { AlertTriangle, Layers } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { LpPoolEvaluation } from '@/domain/lp/types';
import { fmtNegPct, fmtNum, fmtPct, fmtUsd } from '@/domain/shared/format';

export function LpPoolsTable({
  evaluations,
  horizonDays,
  mint,
}: {
  evaluations: LpPoolEvaluation[];
  horizonDays: number;
  mint: string;
}) {
  return (
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
          <Layers className="h-3.5 w-3.5 text-tq-info" />
          Cross-DEX Pool Comparison, LVR Arbitrage Bleed &amp; Breakeven Hurdle
          <QuantTooltip
            label="LVR-Adjusted Breakeven Hurdle"
            summary="Compares effective Range Fee APR against LVR (Loss-Versus-Rebalancing), horizon IL, and Solana rebalance costs."
            formula="Net_LVR = Fees − (σ²·Eff·√t / 8) − Rebal_Drag"
          />
        </h3>
        <span className="text-[11px] text-tq-muted">
          Source: CoinGecko <code className="tq-code text-tq-ink">/tokens/{mint.slice(0, 6)}.../pools</code> + 168h OHLCV
        </span>
      </div>

      <div tabIndex={0} className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
            <tr>
              <th className="py-2 pr-3">Pool &amp; Venue</th>
              <th className="py-2 pr-3 text-right">Fee</th>
              <th className="py-2 pr-3 text-right">TVL</th>
              <th className="py-2 pr-3 text-right">Range APR</th>
              <th className="py-2 pr-3 text-right">Touch / Term</th>
              <th className="py-2 pr-3 text-right">Turnover / Req</th>
              <th className="py-2 pr-3 text-right">Exp {horizonDays}d IL</th>
              <th className="py-2 pr-3 text-right">LVR Bleed</th>
              <th className="py-2 pr-3 text-right">Net vs HODL</th>
              <th className="py-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tq-border tnum">
            {evaluations.map((ev) => {
              const clearsHurdle = ev.actualDailyTurnoverPct >= ev.breakevenDailyTurnoverPct;
              return (
                <tr key={ev.poolAddress} className="hover:bg-tq-elevated/40">
                  <td className="py-2 pr-3 font-sans">
                    <div className="font-medium text-tq-ink">{ev.poolName}</div>
                    <div className="text-[10px] text-tq-muted">
                      {ev.dex}
                      {ev.pairAnnualVolPct !== undefined ? ` · Pair σ ${ev.pairAnnualVolPct.toFixed(1)}%` : ''}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-ink">{(ev.feeTierBps / 100).toFixed(2)}%</td>
                  <td className="py-2 pr-3 text-right text-tq-ink">{fmtUsd(ev.reserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-tq-info">{fmtNum(ev.effectiveRangeFeeAprPct, 1)}%</td>
                  <td className="py-2 pr-3 text-right text-tq-ink">
                    {ev.firstPassageTouchProbPct.toFixed(0)}% / {ev.terminalOutOfRangeProbPct.toFixed(0)}%
                  </td>
                  <td className={`py-2 pr-3 text-right ${clearsHurdle ? 'text-tq-pos' : 'text-tq-warn'}`}>
                    {ev.actualDailyTurnoverPct.toFixed(0)}% / {ev.breakevenDailyTurnoverPct.toFixed(0)}%
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-neg">
                    {fmtPct(ev.clmmEfficiencyMultiplier > 1 ? ev.expectedClmmIlHorizonPct : ev.expectedCpmmIlHorizonPct)}
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-warn">
                    {fmtNegPct(ev.expectedLvrCostPct, 2)}
                  </td>
                  <td className={`py-2 pr-3 text-right font-semibold ${ev.netClmmEdgeAfterLvrPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                    {fmtPct(ev.netClmmEdgeAfterLvrPct)}
                  </td>
                  <td className="py-2 text-right font-sans">
                    {ev.isAnomalyFlagged ? (
                      <span title={ev.anomalyReason} className="inline-flex items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-neg">
                        <AlertTriangle className="h-3 w-3" /> Spoof Alert
                      </span>
                    ) : ev.effectiveRangeFeeAprPct <= 0 || ev.timeInRangeProbPct <= 0 ? (
                      <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-warn">
                        Out of Range
                      </span>
                    ) : clearsHurdle && ev.netClmmEdgeAfterLvrPct >= 0 ? (
                      <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-pos">
                        Clears LVR
                      </span>
                    ) : (
                      <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-warn">
                        LVR/IL &gt; Fees
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
