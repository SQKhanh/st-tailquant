'use client';

import React from 'react';
import { ImpermanentLossChart } from '@/components/charts/ImpermanentLossChart';
import { TvLpReplayChart } from '@/components/charts/TvLpReplayChart';
import { computeAdaptiveRatioPrecision } from '@/components/charts/tvTheme';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import { fmtNegPct, fmtPct } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { LpControlsBar } from './LpControlsBar';
import { LpPathFrontierPanel } from './LpPathFrontierPanel';
import { LpPoolsTable } from './LpPoolsTable';
import { LpRangeInspector } from './LpRangeInspector';
import { LpShockSimulator } from './LpShockSimulator';
import { LpWhaleHoldersSection } from './LpWhaleHoldersSection';
import { useLpState } from './useLpState';
import { VolatilityAndCarryPanel } from './VolatilityAndCarryPanel';

export function LpPlannerTab({
  selectedMintOverride,
  initialPermalink,
  isActive = true,
  onScanHolderWallet,
}: {
  selectedMintOverride?: string | null;
  initialPermalink?: TailQuantPermalinkState | null;
  isActive?: boolean;
  onScanHolderWallet?: (address: string) => void;
}) {
  const s = useLpState(selectedMintOverride, initialPermalink);
  const bandFmt = computeAdaptiveRatioPrecision(Math.max(0.002, s.upperRatio - s.lowerRatio));

  return (
    <div className="space-y-2.5">
      <fieldset className="min-w-0" disabled={Boolean(s.capitalWarning)}>
        <LpControlsBar
          mint={s.mint}
          setMint={s.setMint}
          loading={s.loading}
          onRefresh={() => void s.fetchLp(undefined, true)}
          canExport={Boolean(s.data)}
          onExportBundle={s.exportLpBundle}
          isActive={isActive}
          permalinkState={s.capitalWarning ? undefined : {
            tab: 'lp',
            mint: s.mint,
            lower: s.lowerPct,
            upper: s.upperPct,
            cap: s.capitalUsd,
            horizon: (s.horizonDays === 7 || s.horizonDays === 30 || s.horizonDays === 90 ? s.horizonDays : 30) as 7 | 30 | 90,
          }}
        />
      </fieldset>

      {s.needsRefresh && !s.capitalWarning && <p role="status" className="text-sm text-tq-muted">Select Refresh to load the corrected position.</p>}
      {s.error && <ErrorBanner message={s.error} onRetry={() => void s.fetchLp(undefined, true)} />}

      {(s.data || s.capitalWarning || s.needsRefresh) && (
        <>
          {/* Chart-First 8/4 Asymmetric Workstation: 720h Candlestick Replay Stage + CLMM Inspector Rail */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
            {s.data && <div className="min-w-0 space-y-2.5 lg:col-span-8">
              <div className="rounded-md border border-tq-border bg-tq-surface p-2.5 sm:p-3">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 border-b border-tq-border pb-1.5">
                  <div>
                    <div className="text-[11px] font-medium text-tq-muted">
                      Range Replay &amp; Net Carry Verdict ({s.data.referencePool.name})
                    </div>
                    <h2 className="font-display tnum text-2xl font-bold text-tq-ink-strong sm:text-[26px]">
                      {s.topCleanEval
                        ? `${s.topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}% Range APR · Net Edge ${fmtPct(s.topCleanEval.netClmmEdgeAfterLvrPct)}`
                        : 'Evaluating CLMM Path...'}
                    </h2>
                  </div>
                  <div className="tnum text-xs text-tq-muted">
                    Band{' '}
                    <span className="font-semibold text-tq-warn">{bandFmt.format(s.lowerRatio)}</span> –{' '}
                    <span className="font-semibold text-tq-pos">{bandFmt.format(s.upperRatio)}</span>
                  </div>
                </div>

                <TvLpReplayChart
                  bars={s.data.ohlcvBars}
                  lowerPct={s.lowerPct}
                  upperPct={s.upperPct}
                  horizonDays={s.horizonDays}
                  pairLabel={`${s.data.referencePool.name} (${s.horizonDays}d Pair Ratio vs Band)`}
                />
              </div>

              {s.topCleanEval && (
                <LpShockSimulator
                  capitalUsd={s.capitalUsd}
                  horizonDays={s.horizonDays}
                  lowerPct={s.lowerPct}
                  upperPct={s.upperPct}
                  shockPct={s.shockPct}
                  setShockPct={s.setShockPct}
                  fullRangeFeeAprPct={s.topCleanEval.fullRangeFeeAprPct}
                  effectiveRangeFeeAprPct={s.topCleanEval.effectiveRangeFeeAprPct}
                />
              )}
            </div>}

            <aside className="min-w-0 divide-y divide-tq-border rounded-md border border-tq-border bg-tq-surface lg:col-span-4">
              {s.data && <div className="grid grid-cols-2 divide-x divide-y divide-tq-border">
                <MetricCard
                  compact
                  flush
                  label="Realized Vol (Ann.)"
                  value={`${s.data.volatility.annualizedVolPct.toFixed(1)}%`}
                  sub={`Daily σ ${s.data.volatility.dailyVolPct.toFixed(2)}% (${s.data.volatility.ohlcvBars}h)`}
                  tone="amber"
                />
                <MetricCard
                  compact
                  flush
                  label="Range Fee APR"
                  value={s.topCleanEval ? `${s.topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}%` : '—'}
                  sub={
                    s.topCleanEval
                      ? `${s.topCleanEval.clmmEfficiencyMultiplier.toFixed(2)}x CLMM · ${s.topCleanEval.timeInRangeProbPct.toFixed(0)}% in-range`
                      : ''
                  }
                  tone="emerald"
                />
                <MetricCard
                  compact
                  flush
                  label="1st-Passage Breach"
                  value={s.topCleanEval ? `${s.topCleanEval.firstPassageTouchProbPct.toFixed(0)}% Touch` : '—'}
                  sub={
                    s.topCleanEval
                      ? `Term ${s.topCleanEval.terminalOutOfRangeProbPct.toFixed(0)}% (↓${s.topCleanEval.lowerBreachProbPct.toFixed(0)}% ↑${s.topCleanEval.upperBreachProbPct.toFixed(0)}%)`
                      : '—'
                  }
                  tone="rose"
                  tooltip={{
                    summary:
                      'Reflection Principle barrier probability guarantees Continuous Path Touch Prob ≥ Terminal Expiry Breach Prob under GBM diffusion.',
                    formula: 'P_touch(τ) ≥ P_terminal(τ)',
                  }}
                />
                <MetricCard
                  compact
                  flush
                  label="LVR-Adjusted Edge"
                  value={s.topCleanEval ? fmtPct(s.topCleanEval.netClmmEdgeAfterLvrPct) : '—'}
                  sub={
                    s.topCleanEval
                      ? `LVR ${fmtNegPct(s.topCleanEval.expectedLvrCostPct)} · Rebal ${fmtNegPct(s.topCleanEval.rebalanceDragPct)}`
                      : '$0'
                  }
                  tone={(s.topCleanEval?.netClmmEdgeAfterLvrPct ?? 0) >= 0 ? 'emerald' : 'rose'}
                  tooltip={{
                    summary:
                      'Separates ongoing Loss-Versus-Rebalancing (σ² arbitrage bleed) from discrete range-reset gas/slippage drag.',
                    formula: 'Net_LVR = Fees − LVR(σ²,√t) − Rebal_Drag',
                  }}
                />
                <div className="col-span-2">
                  <MetricCard
                    compact
                    flush
                    label="Top-10 Whales"
                    value={s.data.whaleHolders ? `${s.data.whaleHolders.top10Pct.toFixed(1)}%` : 'N/A'}
                    sub={s.data.whaleHolders ? `Top 1 wallet: ${s.data.whaleHolders.top1Pct.toFixed(1)}%` : 'CoinGecko /top_holders'}
                    tone={(s.data.whaleHolders?.top10Pct ?? 0) > 50 ? 'rose' : 'cyan'}
                  />
                </div>
              </div>}

              <LpRangeInspector
                capitalInput={s.capitalInput}
                setCapitalInput={s.setCapitalInput}
                capitalWarning={s.capitalWarning}
                horizonDays={s.horizonDays}
                setHorizonDays={s.setHorizonDays}
                lowerPct={s.lowerPct}
                setLowerPct={s.setLowerPct}
                upperPct={s.upperPct}
                setUpperPct={s.setUpperPct}
              />
            </aside>
          </div>
        </>
      )}

      {s.data && (
        <>
          <ImpermanentLossChart curve={s.ilCurve} lowerRatio={s.lowerRatio} upperRatio={s.upperRatio} />
          <VolatilityAndCarryPanel volEstimators={s.data.volEstimators} hedgedCarry={s.liveHedgedCarry} />
          <LpPathFrontierPanel
            replay={s.liveEmpiricalReplay}
            frontier={s.liveRangeFrontier}
            lowerPct={s.lowerPct}
            upperPct={s.upperPct}
            onApplyPresetWidth={(l, u) => {
              s.setLowerPct(l);
              s.setUpperPct(u);
            }}
          />
          <LpPoolsTable evaluations={s.evaluations} horizonDays={s.horizonDays} mint={s.mint} />
          <LpWhaleHoldersSection
            whaleHolders={s.data.whaleHolders}
            onScanHolderWallet={onScanHolderWallet}
          />
        </>
      )}
    </div>
  );
}
