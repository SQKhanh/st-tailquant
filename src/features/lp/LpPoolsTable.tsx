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
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Layers className="h-3.5 w-3.5 text-cyan-400" />
          Cross-DEX Pool Comparison, LVR Arbitrage Bleed &amp; Breakeven Hurdle
          <QuantTooltip
            label="LVR-Adjusted Breakeven Hurdle"
            summary="Compares effective Range Fee APR against LVR (Loss-Versus-Rebalancing), horizon IL, and Solana rebalance costs."
            formula="Net_LVR = Fees − (σ²·Eff·√t / 8) − Rebal_Drag"
          />
        </h3>
        <span className="text-[11px] text-slate-400">
          Source: CoinGecko <code className="text-slate-300">/tokens/{mint.slice(0, 6)}.../pools</code> + 168h OHLCV
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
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
          <tbody className="divide-y divide-slate-800/70 font-mono-num">
            {evaluations.map((ev) => {
              const clearsHurdle = ev.actualDailyTurnoverPct >= ev.breakevenDailyTurnoverPct;
              return (
                <tr key={ev.poolAddress} className="hover:bg-slate-800/30">
                  <td className="py-2 pr-3 font-sans">
                    <div className="font-medium text-slate-200">{ev.poolName}</div>
                    <div className="text-[10px] text-slate-500">
                      {ev.dex}
                      {ev.pairAnnualVolPct !== undefined ? ` · Pair σ ${ev.pairAnnualVolPct.toFixed(1)}%` : ''}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-300">{(ev.feeTierBps / 100).toFixed(2)}%</td>
                  <td className="py-2 pr-3 text-right text-slate-300">{fmtUsd(ev.reserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-cyan-400">{fmtNum(ev.effectiveRangeFeeAprPct, 1)}%</td>
                  <td className="py-2 pr-3 text-right text-slate-300">
                    {ev.firstPassageTouchProbPct.toFixed(0)}% / {ev.terminalOutOfRangeProbPct.toFixed(0)}%
                  </td>
                  <td className={`py-2 pr-3 text-right ${clearsHurdle ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {ev.actualDailyTurnoverPct.toFixed(0)}% / {ev.breakevenDailyTurnoverPct.toFixed(0)}%
                  </td>
                  <td className="py-2 pr-3 text-right text-rose-400">
                    {fmtPct(ev.clmmEfficiencyMultiplier > 1 ? ev.expectedClmmIlHorizonPct : ev.expectedCpmmIlHorizonPct)}
                  </td>
                  <td className="py-2 pr-3 text-right text-amber-400">
                    {fmtNegPct(ev.expectedLvrCostPct, 2)}
                  </td>
                  <td className={`py-2 pr-3 text-right font-semibold ${ev.netClmmEdgeAfterLvrPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {fmtPct(ev.netClmmEdgeAfterLvrPct)}
                  </td>
                  <td className="py-2 text-right font-sans">
                    {ev.isAnomalyFlagged ? (
                      <span title={ev.anomalyReason} className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                        <AlertTriangle className="h-3 w-3" /> Spoof Alert
                      </span>
                    ) : ev.effectiveRangeFeeAprPct <= 0 || ev.timeInRangeProbPct <= 0 ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                        Out of Range
                      </span>
                    ) : clearsHurdle && ev.netClmmEdgeAfterLvrPct >= 0 ? (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        Clears LVR
                      </span>
                    ) : (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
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
