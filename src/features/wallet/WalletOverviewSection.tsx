'use client';

import React from 'react';
import { Flame, ShieldAlert } from 'lucide-react';
import { MetricCard } from '@/components/ui/MetricCard';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { WalletRiskReport, WalletStressScenario } from '@/domain/portfolio/types';
import { fmtUsd } from '@/domain/shared/format';

export function WalletOverviewSection({
  report,
  stressScenarios,
}: {
  report: WalletRiskReport;
  stressScenarios: WalletStressScenario[];
}) {
  return (
    <div className="space-y-4">
      {report.spoofFilteredCount !== undefined && report.spoofFilteredCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Anti-Spoof Filter Quarantine:</strong> Blocked {report.spoofFilteredCount} phantom/low-volume mark(s) (~
              {fmtUsd(report.spoofFilteredPhantomUsd ?? 0, true)}) from distorting NAV &amp; HHI.
            </span>
          </div>
          {report.spoofFilteredTokens && (
            <span className="font-mono-num text-[11px] text-amber-300">
              {report.spoofFilteredTokens.map((t) => `${t.symbol} (${fmtUsd(t.phantomUsd, true)})`).join(', ')}
            </span>
          )}
        </div>
      )}

      <div data-tour="wallet-kpi" className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <MetricCard
          label="Clean Paper NAV"
          value={fmtUsd(report.totalValueUsd)}
          sub={`SOL ${report.solBalance.toFixed(2)} (${report.totalTokenAccounts ?? report.pricedTokenCount} accounts)`}
          tone="slate"
        />
        <MetricCard
          label="True Exit Value"
          value={fmtUsd(report.trueExitValueUsd)}
          sub={`Exit Haircut -${fmtUsd(report.estimatedExitHaircutUsd)}`}
          tone="emerald"
          tooltip={{
            summary: 'Estimated net proceeds after deducting reserve-depth exit impact across non-stable SPL assets.',
            formula: 'Exit_Val = ∑ Value_i × (1 − min(0.90, Value_i / TVL_i))',
          }}
        />
        <MetricCard
          label="Concentration (HHI)"
          value={Math.round(report.hhiIndex).toLocaleString()}
          sub={report.concentrationRegime}
          tone={
            report.concentrationRegime === 'CRITICAL'
              ? 'rose'
              : report.concentrationRegime === 'CONCENTRATED'
                ? 'amber'
                : 'emerald'
          }
          tooltip={{
            summary: 'Herfindahl-Hirschman Index from 0 to 10,000 measuring concentration risk.',
            formula: 'HHI = ∑ w_i² (10,000 = 100% single asset)',
          }}
        />
        <MetricCard
          label="Empirical 30d β"
          value={report.portfolioBetaVsSol.toFixed(2)}
          sub={`Measured ${report.measuredBetaCoveragePct.toFixed(0)}% of NAV`}
          tone="cyan"
          tooltip={{
            label: 'Portfolio 30d β vs SOL',
            summary: 'Value-weighted 30-day empirical OLS beta vs SOL/USDC (stables = 0.00, SOL/LST = 1.00).',
            formula: 'β_i = Cov(r_i, r_SOL) / Var(r_SOL)',
            uppercaseLabel: false,
          }}
        />
        <MetricCard
          label="Thin Exit Tokens"
          value={String(report.thinExitCount)}
          sub="Exit cost > 2% TVL"
          tone={report.thinExitCount > 0 ? 'rose' : 'emerald'}
        />
        <MetricCard
          label="Long-Tail Weight"
          value={`${report.buckets.longTailPct.toFixed(1)}%`}
          sub={`SOL ${report.buckets.solPct.toFixed(0)}% · Stables ${report.buckets.stablePct.toFixed(0)}%`}
          tone={report.buckets.longTailPct > 40 ? 'amber' : 'slate'}
        />
      </div>

      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between text-[11px] font-mono-num text-slate-400">
          <span>Portfolio Bucket Breakdown</span>
          <span>
            SOL {report.buckets.solPct.toFixed(1)}% · Stables {report.buckets.stablePct.toFixed(1)}% · RWA{' '}
            {report.buckets.rwaPct.toFixed(1)}% · Long-Tail {report.buckets.longTailPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
          <div style={{ width: `${report.buckets.solPct}%` }} className="bg-emerald-400" />
          <div style={{ width: `${report.buckets.stablePct}%` }} className="bg-cyan-400" />
          <div style={{ width: `${report.buckets.rwaPct}%` }} className="bg-indigo-400" />
          <div style={{ width: `${report.buckets.longTailPct}%` }} className="bg-amber-400" />
        </div>
        <div className="mt-1.5 flex flex-wrap gap-3 text-[10px] text-slate-400">
          <span className="text-emerald-400">■ SOL/LST</span>
          <span className="text-cyan-400">■ Stablecoins</span>
          <span className="text-indigo-400">■ RWA</span>
          <span className="text-amber-400">■ Long-Tail</span>
        </div>
      </div>

      {stressScenarios.length > 0 && (
        <div data-tour="wallet-stress" className="rounded-xl border border-tq-border bg-tq-surface p-4">
          <div className="mb-2 flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-400" />
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
              Beta-Scaled Portfolio Macro &amp; Liquidity Stress Tests
              <QuantTooltip
                label="Beta-Scaled Stress Tests"
                summary="Applies SOL shock scaled by measured 30-day Beta plus reserve-ratio exit haircut; stables remain 1:1 cash."
                formula="Shock_i = clamp(β_i × SOL_Shock, −96%, +150%)"
              />
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {stressScenarios.map((sc) => (
              <div key={sc.id} className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
                <div className="text-xs font-semibold text-slate-200">{sc.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{sc.description}</div>
                <div className="mt-2 flex items-baseline justify-between font-mono-num">
                  <span className="text-sm font-semibold text-rose-400">
                    -{fmtUsd(sc.drawdownUsd)} (-{sc.drawdownPct.toFixed(1)}%)
                  </span>
                  <span className="text-[11px] text-slate-300">Post: {fmtUsd(sc.postShockUsd)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
