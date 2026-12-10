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
    <div className="space-y-3.5">
      <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-tq-pos">
            1. Survivorship-Bias Verdict (90d Solana Cohort + Delisted Dead Tokens)
          </h3>
          <div className="flex items-center gap-2">
            <span className="tnum text-[11px] text-tq-muted">EMA (9/21) Breakout · 1d (90d)</span>
            <Link
              href="/?tab=backtester"
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-pos hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Backtester →
            </Link>
          </div>
        </div>
        {brief.basket ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tnum">
            <div className="rounded border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[11px] font-medium text-tq-muted">Unbiased Cohort Net</div>
              <div className={`mt-1 text-lg font-bold ${brief.basket.unbiasedNetReturnPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                {fmtPct(brief.basket.unbiasedNetReturnPct)}
              </div>
              <div className="text-[10px] text-tq-muted">{brief.basket.poolCount} pools incl. delisted</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[11px] font-medium text-tq-muted">Survivor-Only Illusion</div>
              <div className="mt-1 text-lg font-bold text-tq-warn">
                {fmtPct(brief.basket.survivorOnlyNetReturnPct)}
              </div>
              <div className="text-[10px] text-tq-muted">{brief.basket.survivorCount} surviving pools</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[11px] font-medium text-tq-muted">Strategy Bias Gap</div>
              <div className="mt-1 text-lg font-bold text-tq-neg">
                {fmtPct(brief.basket.survivorshipBiasGapPct)}
              </div>
              <div className="text-[10px] text-tq-muted">Asset B&amp;H Gap {fmtPct(brief.basket.assetSurvivorshipGapPct)}</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-3">
              <div className="text-[11px] font-medium text-tq-muted">Dead / Collapsed</div>
              <div className="mt-1 text-lg font-bold text-tq-neg">
                {brief.basket.distressedCount}/{brief.basket.poolCount} ({brief.basket.distressedRatePct.toFixed(0)}%)
              </div>
              <div className="text-[10px] text-tq-muted">
                {brief.basket.totalInactiveSolanaTracked?.toLocaleString() ?? 0} SOL inactive tracked
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-tq-muted">{loading ? 'Evaluating historical cohort...' : 'Unavailable'}</div>
        )}
      </section>

      <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-tq-info">
            2. Execution Dispersion &amp; RWA Net Arbitrage Check ($25K Notional)
          </h3>
          <div className="flex items-center gap-2">
            <span className="tnum text-[11px] text-tq-muted">
              US Equity Session: {equitySession.label}
            </span>
            <Link
              href="/?tab=execution"
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-info hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Audit Execution →
            </Link>
          </div>
        </div>
        {brief.matrix && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tnum">
              <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-3">Asset</th>
                  <th className="py-1.5 pr-3 text-right">Spot Ref</th>
                  <th className="py-1.5 pr-3 text-right">1× Impact</th>
                  <th className="py-1.5 pr-3 text-right">Optimal TWAP</th>
                  <th className="py-1.5 text-right">Est. Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border">
                {brief.matrix.rows.map((r) => (
                  <tr key={r.mint}>
                    <td className="py-1.5 pr-3 font-sans font-semibold text-tq-ink">{r.symbol}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPrice(r.referencePriceUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-warn">
                      {r.singleClipImpactBps !== null ? `${fmtNum(r.singleClipImpactBps, 1)} bps` : 'UNROUTABLE'}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-tq-info">
                      {r.optimalTwapImpactBps !== null
                        ? `${r.optimalSlices}× (${fmtNum(r.optimalTwapImpactBps, 1)} bps)`
                        : 'UNROUTABLE'}
                    </td>
                    <td className="py-1.5 text-right text-tq-pos">
                      {r.singleClipImpactBps !== null ? fmtUsd(r.savingsUsd) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-tq-warn">
              3. LP Yield vs LVR Arbitrage Bleed ({brief.lpTop?.poolName ?? 'SOL/USDC'})
            </h3>
            <Link
              href="/?tab=lp"
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-warn hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Stress LP →
            </Link>
          </div>
          {brief.lpTop ? (
            <div className="grid grid-cols-2 gap-2.5 tnum text-xs">
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">Range Fee APR</div>
                <div className="mt-1 text-base font-bold text-tq-pos">{brief.lpTop.effectiveRangeFeeAprPct.toFixed(1)}%</div>
                <div className="text-[10px] text-tq-muted">
                  {brief.lpVolReport?.activeEstimator === 'YANG_ZHANG' ? 'Yang-Zhang σ' : '168h Ann. σ'}{' '}
                  {brief.lpVolPct.toFixed(1)}%
                  {brief.lpHedgedCarry ? ` · σ* ${brief.lpHedgedCarry.breakEvenVolPct.toFixed(1)}%` : ''}
                </div>
              </div>
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">Net LVR Edge (30d)</div>
                <div className={`mt-1 text-base font-bold ${brief.lpTop.netClmmEdgeAfterLvrPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                  {fmtPct(brief.lpTop.netClmmEdgeAfterLvrPct)}
                </div>
                <div className="text-[10px] text-tq-muted">
                  {brief.lpHedgedCarry
                    ? `0.5× Hedged ${fmtPct(brief.lpHedgedCarry.deltaHedgedCarryAprPct)}`
                    : `LVR ${fmtNegPct(brief.lpTop.expectedLvrCostPct, 2)}`}{' '}
                  · Touch {brief.lpTop.firstPassageTouchProbPct.toFixed(0)}%
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-tq-muted">{loading ? 'Measuring LP diffusion...' : 'Unavailable'}</div>
          )}
        </section>

        <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-tq-info">
              4. Wallet Anti-Spoof NAV &amp; Concentration Audit
            </h3>
            <Link
              href="/?tab=wallet"
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-info hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Wallet &amp; De-Risk →
            </Link>
          </div>
          {brief.wallet ? (
            <div className="grid grid-cols-2 gap-2.5 tnum text-xs">
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">Clean Paper / Exit NAV</div>
                <div className="mt-1 text-base font-bold text-tq-ink-strong">{fmtUsd(brief.wallet.totalValueUsd)}</div>
                <div className="text-[10px] text-tq-pos">Exit {fmtUsd(brief.wallet.trueExitValueUsd)}</div>
              </div>
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">HHI &amp; Empirical 30d β</div>
                <div className="mt-1 text-base font-bold text-tq-info">{Math.round(brief.wallet.hhiIndex).toLocaleString()}</div>
                <div className="text-[10px] text-tq-muted">
                  30d β {brief.wallet.portfolioBetaVsSol.toFixed(2)} · {brief.wallet.spoofFilteredCount ?? 0} spoof quarantined
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-tq-muted">{loading ? 'Auditing wallet holdings...' : 'Unavailable'}</div>
          )}
        </section>
      </div>
    </div>
  );
}
