'use client';

import React from 'react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { CashCarryScannerPanel } from './CashCarryScannerPanel';
import { CorrelationMatrixPanel } from './CorrelationMatrixPanel';
import { CrossDexDislocationPanel } from './CrossDexDislocationPanel';
import { DepthMatrixPanel } from './DepthMatrixPanel';
import { ExecutionControlsBar } from './ExecutionControlsBar';
import { ExitLadderPanel } from './ExitLadderPanel';
import { PerpsAndFlowPanel } from './PerpsAndFlowPanel';
import { RwaMonitorTable } from './RwaMonitorTable';
import { useExecutionState } from './useExecutionState';

export function ExecutionTab({
  initialMint,
  initialPool,
  initialOrderUsd,
  initialDirection,
  isActive = true,
  onJumpToBacktest,
}: {
  initialMint?: string | null;
  initialPool?: string | null;
  initialOrderUsd?: number | null;
  initialDirection?: 'buy' | 'sell' | null;
  isActive?: boolean;
  onJumpToBacktest?: (pool: string) => void;
}) {
  const s = useExecutionState({ initialMint, initialPool, initialOrderUsd, initialDirection });
  const tierMax =
    s.data?.curve?.find((p) => p.orderUsd === s.orderUsd);

  const saved = !tierMax || tierMax.unroutable || tierMax.error || tierMax.slippageBps === null
    ? null : s.data?.twapRecommendation.estimatedSavedUsd ?? null;

  return (
    <div className="min-w-0 space-y-2.5">
      <ExecutionControlsBar
        selectedMint={s.selectedMint}
        customMint={s.customMint}
        setCustomMint={s.setCustomMint}
        setSelectedMint={s.setSelectedMint}
        setSelectedPool={s.setSelectedPool}
        inputWarning={s.inputWarning}
        setInputWarning={s.setInputWarning}
        customOrderInput={s.customOrderInput}
        setCustomOrderInput={s.setCustomOrderInput}
        orderWarning={s.orderWarning}
        setOrderWarning={s.setOrderWarning}
        setOrderUsd={s.setOrderUsd}
        direction={s.direction}
        onToggleDirection={() => s.setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
        loading={s.loading}
        onRefresh={s.refreshAll}
        onExportBundle={s.exportExecutionBundle}
        isActive={isActive}
        permalinkState={{
          tab: 'execution',
          mint: s.selectedMint,
          pool: s.selectedPool || undefined,
          sizeUsd: s.orderUsd,
          dir: s.direction,
        }}
      />

      {s.error && <ErrorBanner message={s.error} onRetry={s.refreshAll} />}

      <DepthMatrixPanel
        matrix={s.matrix}
        direction={s.direction}
        activeMint={s.selectedMint}
        loading={s.matrixLoading}
        error={s.matrixError}
        onRetry={() => void s.loadMatrix(undefined, true)}
        onSelectRow={(m, p) => {
          s.setSelectedMint(m);
          s.setCustomMint(m);
          s.setSelectedPool(p);
        }}
      />

      {s.data && (
        <>
          <div className="grid grid-cols-2 divide-x divide-y divide-tq-border rounded-md border border-tq-border bg-tq-surface md:grid-cols-4 md:divide-y-0">
            <MetricCard
              compact
              flush
              label={`CoinGecko Ref (${s.data.symbol})`}
              value={fmtPrice(s.data.referencePriceUsd)}
              sub={`Jup $100: ${fmtPrice(s.data.baselineJupiterPriceUsd)} (${s.data.crossVenueBasisBps >= 0 ? '+' : ''}${s.data.crossVenueBasisBps.toFixed(1)} bps)`}
              tone="cyan"
            />
            <MetricCard
              compact
              flush
              label={`${fmtUsd(s.orderUsd, true)} Single Impact`}
              value={
                tierMax && !tierMax.error && !tierMax.unroutable && tierMax.slippageBps !== null
                  ? `${fmtNum(tierMax.slippageBps, 1)} bps`
                  : tierMax?.unroutable ? 'Unroutable' : 'Unavailable'
              }
              sub={
                !tierMax ? 'No quote for this size' : tierMax.error || tierMax.unroutable || tierMax.slippageBps === null
                  ? tierMax.errorReason || 'No Jupiter route at size'
                  : `Hidden cost ${fmtUsd(tierMax?.hiddenCostUsd ?? 0)}`
              }
              tone={
                !tierMax || tierMax.error || tierMax.unroutable || tierMax.slippageBps === null || tierMax.slippageBps > 25
                  ? 'rose'
                  : 'emerald'
              }
            />
            <MetricCard
              compact
              flush
              label="Optimal TWAP Split"
              value={
                s.data.twapRecommendation.unroutable ||
                s.data.twapRecommendation.recommendedSliceSlippageBps === null
                  ? 'Unroutable'
                  : `${s.data.twapRecommendation.optimalSlices} ${s.data.twapRecommendation.optimalSlices === 1 ? 'clip' : 'clips'}`
              }
              sub={
                s.data.twapRecommendation.unroutable ||
                s.data.twapRecommendation.recommendedSliceSlippageBps === null
                  ? `Unroutable at ${fmtUsd(s.orderUsd, true)} (Reduce Notional or Split Across Smaller Venues)`
                  : `${fmtUsd(s.data.twapRecommendation.recommendedSliceUsd)} per clip (~${fmtNum(s.data.twapRecommendation.recommendedSliceSlippageBps, 1)} bps est.)`
              }
              tone={
                s.data.twapRecommendation.unroutable ||
                s.data.twapRecommendation.recommendedSliceSlippageBps === null ||
                s.data.twapRecommendation.exceedsTargetBps
                  ? 'rose'
                  : 'amber'
              }
            />
            <MetricCard
              compact
              flush
              label="Est. Savings vs 1× Clip"
              value={saved === null ? 'N/A' : fmtUsd(saved)}
              sub={`Pacing σ(1h) ${s.data.pacing.hourlyVolPct.toFixed(2)}%`}
              tone={saved === null ? 'amber' : 'emerald'}
            />
          </div>

          <ExitLadderPanel
            curve={s.data.curve}
            exitLadder={s.data.exitLadder}
            pacing={s.data.pacing}
            optimalSlices={s.data.twapRecommendation.optimalSlices}
            orderUsd={s.orderUsd}
            direction={s.direction}
          />
          <PerpsAndFlowPanel derivatives={s.data.derivatives} tradeFlow={s.data.tradeFlow} symbol={s.data.symbol} />
          <CashCarryScannerPanel
            orderUsd={s.orderUsd}
            activeMint={s.selectedMint}
            refreshEpoch={s.refreshEpoch}
            onSelectMint={(m) => {
              s.setSelectedMint(m);
              s.setCustomMint(m);
              s.setSelectedPool('');
            }}
            onScanLoaded={s.setCarryScan}
          />
          <CrossDexDislocationPanel rows={s.data.dislocations || []} symbol={s.data.symbol} />
          <CorrelationMatrixPanel />
          <RwaMonitorTable rows={s.data.tokenizedStocks} onJumpToBacktest={onJumpToBacktest} />
        </>
      )}
      {!s.data && <CorrelationMatrixPanel />}
    </div>
  );
}
