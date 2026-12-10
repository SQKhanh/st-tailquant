'use client';

import React from 'react';
import Link from 'next/link';
import { fmtNegPct, fmtNum, fmtPct, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { getUsEquitySessionStatus } from '@/domain/shared/rwa-session';
import type { BriefStateView } from './briefExport';

export function BriefSections({
  brief,
  loading,
}: {
  brief: BriefStateView;
  loading: boolean;
}) {
  const equitySession = getUsEquitySessionStatus();

  return (
    <div className="space-y-4">
      <section className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            1. Survivorship-Bias Verdict (90d Solana Cohort + Delisted Dead Tokens)
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-[11px] text-slate-400">EMA (9/21) Breakout · 1d (90d)</span>
            <Link
              href="/?tab=backtester"
              className="inline-flex min-h-[44px] items-center rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20 lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Backtester →
            </Link>
          </div>
        </div>
        {brief.basket ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-num">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[10px] uppercase text-slate-400">Unbiased Cohort Net</div>
              <div className={`mt-1 text-lg font-bold ${brief.basket.unbiasedNetReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtPct(brief.basket.unbiasedNetReturnPct)}
              </div>
              <div className="text-[10px] text-slate-500">{brief.basket.poolCount} pools incl. delisted</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[10px] uppercase text-slate-400">Survivor-Only Illusion</div>
              <div className="mt-1 text-lg font-bold text-amber-300">
                {fmtPct(brief.basket.survivorOnlyNetReturnPct)}
              </div>
              <div className="text-[10px] text-slate-500">{brief.basket.survivorCount} surviving pools</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[10px] uppercase text-slate-400">Strategy Bias Gap</div>
              <div className="mt-1 text-lg font-bold text-rose-400">
                {fmtPct(brief.basket.survivorshipBiasGapPct)}
              </div>
              <div className="text-[10px] text-slate-500">Asset B&amp;H Gap {fmtPct(brief.basket.assetSurvivorshipGapPct)}</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[10px] uppercase text-slate-400">Dead / Collapsed</div>
              <div className="mt-1 text-lg font-bold text-rose-300">
                {brief.basket.distressedCount}/{brief.basket.poolCount} ({brief.basket.distressedRatePct.toFixed(0)}%)
              </div>
              <div className="text-[10px] text-slate-500">
                {brief.basket.totalInactiveSolanaTracked?.toLocaleString() ?? 0} SOL inactive tracked
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">{loading ? 'Evaluating historical cohort...' : 'Unavailable'}</div>
        )}
      </section>

      <section className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
            2. Execution Dispersion &amp; RWA Net Arbitrage Check ($25K Notional)
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-[11px] text-slate-400">
              US Equity Session: {equitySession.label}
            </span>
            <Link
              href="/?tab=execution"
              className="inline-flex min-h-[44px] items-center rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20 lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Audit Execution →
            </Link>
          </div>
        </div>
        {brief.matrix && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-num">
              <thead className="border-b border-tq-border text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-1.5 pr-3">Asset</th>
                  <th className="py-1.5 pr-3 text-right">Spot Ref</th>
                  <th className="py-1.5 pr-3 text-right">1× Impact</th>
                  <th className="py-1.5 pr-3 text-right">Optimal TWAP</th>
                  <th className="py-1.5 text-right">Est. Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {brief.matrix.rows.map((r) => (
                  <tr key={r.mint}>
                    <td className="py-1.5 pr-3 font-sans font-semibold text-slate-200">{r.symbol}</td>
                    <td className="py-1.5 pr-3 text-right text-slate-300">{fmtPrice(r.referencePriceUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-amber-300">
                      {r.singleClipImpactBps !== null ? `${fmtNum(r.singleClipImpactBps, 1)} bps` : 'UNROUTABLE'}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-cyan-300">
                      {r.optimalTwapImpactBps !== null
                        ? `${r.optimalSlices}× (${fmtNum(r.optimalTwapImpactBps, 1)} bps)`
                        : 'UNROUTABLE'}
                    </td>
                    <td className="py-1.5 text-right text-emerald-400">
                      {r.singleClipImpactBps !== null ? fmtUsd(r.savingsUsd) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
              3. LP Yield vs LVR Arbitrage Bleed ({brief.lpTop?.poolName ?? 'SOL/USDC'})
            </h2>
            <Link
              href="/?tab=lp"
              className="inline-flex min-h-[44px] items-center rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20 lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Stress LP →
            </Link>
          </div>
          {brief.lpTop ? (
            <div className="grid grid-cols-2 gap-2.5 font-mono-num text-xs">
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Range Fee APR</div>
                <div className="mt-1 text-base font-bold text-emerald-400">{brief.lpTop.effectiveRangeFeeAprPct.toFixed(1)}%</div>
                <div className="text-[10px] text-slate-500">
                  {brief.lpVolReport?.activeEstimator === 'YANG_ZHANG' ? 'Yang-Zhang σ' : '168h Ann. σ'}{' '}
                  {brief.lpVolPct.toFixed(1)}%
                  {brief.lpHedgedCarry ? ` · σ* ${brief.lpHedgedCarry.breakEvenVolPct.toFixed(1)}%` : ''}
                </div>
              </div>
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Net LVR Edge (30d)</div>
                <div className={`mt-1 text-base font-bold ${brief.lpTop.netClmmEdgeAfterLvrPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(brief.lpTop.netClmmEdgeAfterLvrPct)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {brief.lpHedgedCarry
                    ? `0.5× Hedged ${fmtPct(brief.lpHedgedCarry.deltaHedgedCarryAprPct)}`
                    : `LVR ${fmtNegPct(brief.lpTop.expectedLvrCostPct, 2)}`}{' '}
                  · Touch {brief.lpTop.firstPassageTouchProbPct.toFixed(0)}%
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">{loading ? 'Measuring LP diffusion...' : 'Unavailable'}</div>
          )}
        </section>

        <section className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
              4. Wallet Anti-Spoof NAV &amp; Concentration Audit
            </h2>
            <Link
              href="/?tab=wallet"
              className="inline-flex min-h-[44px] items-center rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20 lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Wallet &amp; De-Risk →
            </Link>
          </div>
          {brief.wallet ? (
            <div className="grid grid-cols-2 gap-2.5 font-mono-num text-xs">
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Clean Paper / Exit NAV</div>
                <div className="mt-1 text-base font-bold text-slate-100">{fmtUsd(brief.wallet.totalValueUsd)}</div>
                <div className="text-[10px] text-emerald-400">Exit {fmtUsd(brief.wallet.trueExitValueUsd)}</div>
              </div>
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[10px] text-slate-400">
                  <span className="uppercase">HHI &amp; Empirical 30d</span>{' '}
                  <span className="normal-case">β</span>
                </div>
                <div className="mt-1 text-base font-bold text-cyan-300">{Math.round(brief.wallet.hhiIndex).toLocaleString()}</div>
                <div className="text-[10px] text-slate-400 normal-case">
                  30d β {brief.wallet.portfolioBetaVsSol.toFixed(2)} · {brief.wallet.spoofFilteredCount ?? 0} spoof quarantined
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">{loading ? 'Auditing wallet holdings...' : 'Unavailable'}</div>
          )}
        </section>
      </div>
    </div>
  );
}
