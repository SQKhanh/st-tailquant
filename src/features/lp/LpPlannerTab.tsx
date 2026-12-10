'use client';

import React from 'react';
import { ImpermanentLossChart } from '@/components/charts/ImpermanentLossChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import { fmtNegPct, fmtPct } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { LpControlsBar } from './LpControlsBar';
import { LpPathFrontierPanel } from './LpPathFrontierPanel';
import { LpPoolsTable } from './LpPoolsTable';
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

  return (
    <div className="space-y-4">
      <LpControlsBar
        mint={s.mint}
        setMint={s.setMint}
        capitalUsd={s.capitalUsd}
        setCapitalUsd={s.setCapitalUsd}
        horizonDays={s.horizonDays}
        setHorizonDays={s.setHorizonDays}
        lowerPct={s.lowerPct}
        setLowerPct={s.setLowerPct}
        upperPct={s.upperPct}
        setUpperPct={s.setUpperPct}
        loading={s.loading}
        onRefresh={() => void s.fetchLp(undefined, true)}
        onExportBundle={s.exportLpBundle}
        isActive={isActive}
        permalinkState={{
          tab: 'lp',
          mint: s.mint,
          lower: s.lowerPct,
          upper: s.upperPct,
          cap: s.capitalUsd,
          horizon: (s.horizonDays === 7 || s.horizonDays === 30 || s.horizonDays === 90 ? s.horizonDays : 30) as 7 | 30 | 90,
        }}
      />

      {s.error && <ErrorBanner message={s.error} onRetry={() => void s.fetchLp(undefined, true)} />}

      {s.data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <MetricCard
              label="Realized Vol (Ann.)"
              value={`${s.data.volatility.annualizedVolPct.toFixed(1)}%`}
              sub={`Daily σ ${s.data.volatility.dailyVolPct.toFixed(2)}% (${s.data.volatility.ohlcvBars}h bars)`}
              tone="amber"
            />
            <MetricCard
              label="Range Fee APR"
              value={s.topCleanEval ? `${s.topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}%` : '—'}
              sub={s.topCleanEval ? `${s.topCleanEval.clmmEfficiencyMultiplier.toFixed(2)}x CLMM · ${s.topCleanEval.timeInRangeProbPct.toFixed(0)}% in-range` : ''}
              tone="emerald"
            />
            <MetricCard
              label="1st-Passage Breach"
              value={s.topCleanEval ? `${s.topCleanEval.firstPassageTouchProbPct.toFixed(0)}% Touch` : '—'}
              sub={
                s.topCleanEval
                  ? `Terminal ${s.topCleanEval.terminalOutOfRangeProbPct.toFixed(0)}% (↓${s.topCleanEval.lowerBreachProbPct.toFixed(0)}% ↑${s.topCleanEval.upperBreachProbPct.toFixed(0)}%)`
                  : '—'
              }
              tone="rose"
              tooltip={{
                label: 'Continuous First-Passage Touch vs Terminal Breach',
                summary:
                  'Reflection Principle barrier probability guarantees Continuous Path Touch Prob ≥ Terminal Expiry Breach Prob under GBM diffusion.',
                formula: 'P_touch(τ) ≥ P_terminal(τ)',
              }}
            />
            <MetricCard
              label="LVR-Adjusted Edge"
              value={s.topCleanEval ? fmtPct(s.topCleanEval.netClmmEdgeAfterLvrPct) : '—'}
              sub={
                s.topCleanEval
                  ? `LVR ${fmtNegPct(s.topCleanEval.expectedLvrCostPct)} · Rebal ${fmtNegPct(s.topCleanEval.rebalanceDragPct)}`
                  : '$0'
              }
              tone={(s.topCleanEval?.netClmmEdgeAfterLvrPct ?? 0) >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                label: 'Milionis LVR & Sigma-Coupled Rebalance Cost',
                summary:
                  'Separates ongoing Loss-Versus-Rebalancing (σ² arbitrage bleed) from discrete range-reset gas/slippage drag.',
                formula: 'Net_LVR = Fees − LVR(σ²,√t) − Rebal_Drag',
              }}
            />
            <MetricCard
              label="Top-10 Whales"
              value={s.data.whaleHolders ? `${s.data.whaleHolders.top10Pct.toFixed(1)}%` : 'N/A'}
              sub={s.data.whaleHolders ? `Top 1 wallet: ${s.data.whaleHolders.top1Pct.toFixed(1)}%` : 'CoinGecko /top_holders'}
              tone={(s.data.whaleHolders?.top10Pct ?? 0) > 50 ? 'rose' : 'cyan'}
              className="col-span-2 md:col-span-1"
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
