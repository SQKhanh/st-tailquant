'use client';

import React from 'react';
import { walletEvidence, walletUsd } from '@/domain/portfolio/coverage';
import { SampleSummary } from '@/features/backtester/SampleSummary';
import Link from 'next/link';
import { fmtNegPct, fmtNum, fmtPct, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { getUsEquitySessionStatus } from '@/domain/shared/rwa-session';
import { comparisonAvailable, matrixCoverage, splitEvidence } from '@/features/shared/executionEvidence';
import { splitExample, type BriefStateView } from './briefExport';

export function BriefSections({
  backtestUrl,
  brief,
  loading,
}: {
  backtestUrl?: string;
  brief: BriefStateView;
  loading: boolean;
}) {
  const wallet = walletEvidence(brief.wallet, brief.walletCoverage);
  const example = splitExample(brief.matrix);
  const evidence = example && splitEvidence(example);
  const equitySession = getUsEquitySessionStatus();

  return (
    <div className="space-y-3.5">
      <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-tq-pos">
            1. How much does pool selection change the result?
          </h2>
          <div className="flex items-center gap-2">

            <Link
              href={backtestUrl ?? "/?tab=backtester"}
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-pos hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Backtester →
            </Link>
          </div>
        </div>
        {brief.basket ? (
          <SampleSummary basket={brief.basket} />
        ) : brief.origin === 'missing' || brief.origin === 'not-ready' || brief.origin === 'omitted' ? (
          <p role="status" className="text-xs leading-relaxed text-tq-warn">
            {brief.origin === 'omitted'
              ? 'Sample backtest omitted (?basket=omit). Open /brief for default scenarios or launch from Backtester.'
              : brief.origin === 'missing'
                ? 'This tab no longer has the original run. Reloading or sharing a link does not preserve market data.'
                : 'Only a completed basket can be carried into the brief.'}
            {brief.origin === 'omitted'
              ? ' No default basket was substituted.'
              : ' No default basket was substituted. Open Backtester and select 60s Brief after the basket loads.'}
          </p>
        ) : (
          <div className="text-xs text-tq-muted">{loading ? 'Evaluating historical cohort...' : 'Unavailable'}</div>
        )}
      </section>

      <section className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-tq-info">
            2. What could splitting a {brief.matrix ? fmtUsd(brief.matrix.orderSizeUsd, true) : 'Solana'} order save?
          </h2>
          <div className="flex items-center gap-2">
            <span className="tnum text-[11px] text-tq-muted">
              US Equity Session: {equitySession.label}
            </span>
            <Link
              href={example && brief.matrix
                ? `/?tab=execution&mint=${example.mint}&pool=${example.poolAddress}&sizeUsd=${brief.matrix.orderSizeUsd}&dir=${brief.matrix.direction}`
                : '/?tab=execution'}
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-info hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Audit {example?.symbol ?? 'execution'}
            </Link>
          </div>
        </div>
        {brief.matrix && (
          <div className="mb-3 space-y-1 text-xs leading-relaxed text-tq-ink">
            <p className="text-tq-muted">{brief.matrix.direction.toUpperCase()} · {matrixCoverage(brief.matrix)}</p>
            {evidence ? (
              <>
                <p>Largest modeled saving: {evidence.summary}.</p>
                <p className={evidence.low <= 0 ? 'text-tq-warn' : 'text-tq-ink-strong'}>
                  <strong>{evidence.caveat}</strong> Advantage vs one clip: {evidence.range} at the drift bounds.
                </p>
                <p className="text-[11px] text-tq-muted">{evidence.basis}. Quotes can change between clips.</p>
              </>
            ) : <p>No comparable split shows lower modeled impact. Missing routes are not zero-cost fills.</p>}
          </div>
        )}
        {!brief.matrix && <p className="text-xs text-tq-muted">{loading ? 'Checking Jupiter routes…' : 'Execution quotes unavailable.'}</p>}
        {brief.matrix && (
          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-left text-xs tnum">
              <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-3">Asset</th>
                  <th className="py-1.5 pr-3 text-right">Spot Ref</th>
                  <th className="py-1.5 pr-3 text-right">1× Impact</th>
                  <th className="py-1.5 pr-3 text-right">Modeled TWAP</th>
                  <th className="py-1.5 text-right">Advantage vs 1×</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border">
                {brief.matrix.rows.map((r) => (
                  <tr key={r.mint}>
                    <td className="py-1.5 pr-3 font-sans font-semibold text-tq-ink">{r.symbol}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{r.referencePriceUsd === null ? 'N/A' : fmtPrice(r.referencePriceUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-warn">
                      {r.singleClipImpactBps !== null ? `${fmtNum(r.singleClipImpactBps, 1)} bps` : r.unavailableReason ?? 'UNROUTABLE'}
                    </td>
                    <td className="py-1.5 pr-3 text-right text-tq-info">
                      {r.optimalTwapImpactBps !== null
                        ? `${r.optimalSlices}× (${fmtNum(r.optimalTwapImpactBps, 1)} bps)`
                        : r.unavailableReason ? 'N/A' : 'UNROUTABLE'}
                    </td>
                    <td className={`py-1.5 text-right ${r.savingsUsd !== null && r.savingsUsd < 0 ? 'text-tq-neg' : 'text-tq-pos'}`}>
                      {comparisonAvailable(r) ? fmtUsd(r.savingsUsd) : 'N/A'}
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
            <h2 className="text-xs font-bold text-tq-warn">
              3. LP Yield vs LVR Arbitrage Bleed ({brief.lpTop?.poolName ?? 'SOL/USDC'})
            </h2>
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
            <h2 className="text-xs font-bold text-tq-info">
              4. Wallet Anti-Spoof NAV &amp; Concentration Audit
            </h2>
            <Link
              href="/?tab=wallet"
              className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[10px] font-semibold text-tq-info hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
            >
              Open Wallet &amp; De-Risk →
            </Link>
          </div>
          {wallet.full ? (
            <div className="grid grid-cols-2 gap-2.5 tnum text-xs">
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">Clean Paper / Exit NAV</div>
                <div className="mt-1 text-base font-bold text-tq-ink-strong">{wallet.amount}</div>
                <div className="text-[10px] text-tq-pos">Exit {walletUsd(wallet.full.trueExitValueUsd)}</div>
              </div>
              <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
                <div className="text-[11px] font-medium text-tq-muted">HHI &amp; Empirical 30d β</div>
                <div className="mt-1 text-base font-bold text-tq-info">{Math.round(wallet.full.hhiIndex).toLocaleString()}</div>
                <div className="text-[10px] text-tq-muted">
                  30d β {wallet.full.portfolioBetaVsSol.toFixed(2)} · {wallet.full.spoofFilteredCount ?? 0} spoof quarantined
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-tq-muted">{loading ? 'Auditing wallet holdings...' : <>
              <strong className="text-tq-ink">{wallet.label}: {wallet.amount}</strong>
              <p className="mt-1">{wallet.note}</p>
            </>}</div>
          )}
        </section>
      </div>
    </div>
  );
}
