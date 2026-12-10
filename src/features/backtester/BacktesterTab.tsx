'use client';

import React, { useMemo } from 'react';
import {
  EquityDrawdownChart,
  type EquitySeriesPoint,
} from '@/components/charts/EquityDrawdownChart';
import { PriceSignalsChart } from '@/components/charts/PriceSignalsChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import { fmtNegPct, fmtNegUsd, fmtNum, fmtPct, fmtUsd } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { CohortBreakdownTable } from './CohortBreakdownTable';
import { CohortControls } from './CohortControls';
import { StatsAndRegimePanel } from './StatsAndRegimePanel';
import { TradeAuditTable } from './TradeAuditTable';
import { useBacktestState } from './useBacktestState';
import { ValidationStabilityPanel } from './ValidationStabilityPanel';

export function BacktesterTab({
  selectedPoolOverride,
  initialPermalink,
  isActive = true,
  onInspectLp,
  onAuditExecution,
}: {
  selectedPoolOverride?: string | null;
  initialPermalink?: TailQuantPermalinkState | null;
  isActive?: boolean;
  onInspectLp?: (mint: string) => void;
  onAuditExecution?: (mint: string, pool: string) => void;
}) {
  const s = useBacktestState(selectedPoolOverride, initialPermalink);
  const single = s.data?.mode === 'single' ? s.data.result : undefined;
  const basket = s.data?.mode === 'basket' ? s.data.basket : undefined;

  const chartData: EquitySeriesPoint[] = useMemo(() => {
    if (s.mode === 'single' && single) {
      return single.equityCurve.map((pt) => ({
        label: pt.iso,
        grossEquity: pt.grossEquity,
        netEquity: pt.netEquity,
        drawdownPct: pt.drawdownPct,
      }));
    }
    if (s.mode === 'basket' && basket) {
      return basket.combinedEquityCurve.map((pt) => ({
        label: pt.iso || `Bar ${pt.index}`,
        grossEquity: pt.unbiasedGrossEquity,
        netEquity: pt.unbiasedNetEquity,
        survivorEquity: pt.survivorEquity,
        drawdownPct: pt.drawdownPct,
      }));
    }
    return [];
  }, [s.mode, single, basket]);

  const bhBenchmark = single ? s.data?.benchmarks?.find((b) => b.strategy === 'buy_and_hold') : undefined;
  return (
    <div className="space-y-4">
      <CohortControls
        mode={s.mode}
        setMode={s.setMode}
        poolAddress={s.poolAddress}
        setPoolAddress={s.setPoolAddress}
        strategy={s.strategy}
        setStrategy={s.setStrategy}
        timeframe={s.timeframe}
        setTimeframe={s.setTimeframe}
        capital={s.capital}
        setCapital={s.setCapital}
        feeBps={s.feeBps}
        setFeeBps={s.setFeeBps}
        stopLossPct={s.stopLossPct}
        setStopLossPct={s.setStopLossPct}
        stressMultiplier={s.stressMultiplier}
        setStressMultiplier={s.setStressMultiplier}
        executionTiming={s.executionTiming}
        setExecutionTiming={s.setExecutionTiming}
        customInput={s.customInput}
        setCustomInput={s.setCustomInput}
        customNote={s.customNote}
        searchQuery={s.searchQuery}
        setSearchQuery={s.setSearchQuery}
        searchResults={s.searchResults}
        setSearchResults={s.setSearchResults}
        searching={s.searching}
        loading={s.loading}
        onSearch={() => void s.handleSearch()}
        onAddCustomPool={s.addCustomCohortPool}
        onRun={() => void s.runFetch(undefined, true)}
        onExportCsv={s.handleExportCsv}
        onExportJson={s.handleExportJson}
        onExportBundle={s.handleExportBundle}
        isActive={isActive}
        permalinkState={{
          tab: 'backtester',
          mode: s.mode,
          pool: s.mode === 'single' ? s.poolAddress : undefined,
          strategy: s.strategy,
          timeframe: s.timeframe,
          timing: s.executionTiming,
          cap: s.capital,
          fee: s.feeBps,
          sl: s.stopLossPct,
          mult: s.stressMultiplier,
        }}
      />

      {s.error && <ErrorBanner message={s.error} onRetry={() => void s.runFetch()} />}

      <div data-tour="backtester-kpi">
        {s.mode === 'single' && single && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
              <MetricCard
                label="Gross PnL (Pre-Cost)"
                value={fmtUsd(single.grossPnlUsd)}
                sub={fmtPct(single.grossReturnPct)}
                tone={single.grossPnlUsd >= 0 ? 'emerald' : 'rose'}
                tooltip={{
                  summary: 'Mark-to-market strategy gain before swap fees or AMM slippage.',
                  formula: 'Gross_PnL = ∑ Size_k × (Exit_k / Entry_k − 1)',
                }}
              />
              <MetricCard
                label="Fee + Slippage Drag"
                value={fmtNegUsd(single.totalCostDragUsd)}
                sub={`Fee ${fmtUsd(single.feeDragUsd)} · Slip ${fmtUsd(single.slippageDragUsd)} (${s.stressMultiplier}x)`}
                tone="amber"
                tooltip={{
                  summary: 'Pool swap fees plus dynamic AMM orderbook impact capped at 10% of TVL.',
                  formula: 'Slip_bps = min(2500, (2 + 10000 × Size/TVL) × Stress)',
                }}
              />
              <MetricCard
                label="Net PnL (Realized)"
                value={fmtUsd(single.netPnlUsd)}
                sub={`${fmtPct(single.netReturnPct)} vs HODL ${fmtPct(bhBenchmark?.netReturnPct ?? single.underlyingReturnPct)}`}
                tone={single.netPnlUsd >= 0 ? 'emerald' : 'rose'}
                tooltip={{
                  summary: 'Realized PnL after deducting swap fees and slippage on every trade.',
                  formula: 'Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag',
                }}
              />
              <MetricCard
                label="Max DD / 95% VaR"
                value={fmtNegPct(single.maxDrawdownPct, 2)}
                sub={`VaR ${fmtNegPct(single.var95Pct, 2)} · CVaR ${fmtNegPct(single.cvar99Pct, 2)}`}
                tone={single.maxDrawdownPct > 15 ? 'rose' : 'slate'}
                tooltip={{
                  summary: 'Peak-to-trough drawdown, 95% VaR, and 99% Expected Shortfall.',
                  formula: 'CVaR = mean(worst 3% negative bar returns) ≥ VaR',
                }}
              />
              <MetricCard
                label="Sharpe / Sortino"
                value={fmtNum(single.sharpeRatio)}
                sub={`Sortino ${fmtNum(single.sortinoRatio)}`}
                tone={single.sharpeRatio >= 1 ? 'emerald' : 'slate'}
                tooltip={{
                  summary: 'Annualized return per unit of total (Sharpe) or downside (Sortino) vol.',
                  formula: 'Sharpe = (μ / σ) × √periods_yr | >1.0 Strong',
                }}
              />
              <MetricCard
                label="Win Rate / Trades"
                value={`${single.winRatePct.toFixed(1)}%`}
                sub={`${single.tradeCount} trades · PF ${
                  single.profitFactor === null ? '∞ (0 Losses)' : fmtNum(single.profitFactor)
                }`}
                tone="slate"
              />
            </div>

            {(onInspectLp || onAuditExecution) && s.data?.pool?.baseMint && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {onInspectLp && (
                  <button
                    type="button"
                    onClick={() => onInspectLp(s.data!.pool!.baseMint)}
                    className="min-h-[44px] rounded border border-cyan-500/40 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20 lg:min-h-0"
                  >
                    Stress {s.data.pool.baseSymbol} in LP Planner →
                  </button>
                )}
                {onAuditExecution && (
                  <button
                    type="button"
                    onClick={() => onAuditExecution(s.data!.pool!.baseMint, s.data!.pool!.address)}
                    className="min-h-[44px] rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 lg:min-h-0"
                  >
                    Audit {s.data.pool.baseSymbol} Execution Depth →
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {s.mode === 'basket' && basket && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <MetricCard
              label="Unbiased Cohort Return"
              value={fmtPct(basket.unbiasedNetReturnPct)}
              sub={`Gross ${fmtPct(basket.unbiasedGrossReturnPct)} across ${basket.poolCount} pools`}
              tone={basket.unbiasedNetReturnPct >= 0 ? 'emerald' : 'rose'}
            />
            <MetricCard
              label="Survivor-Only Illusion"
              value={fmtPct(basket.survivorOnlyNetReturnPct)}
              sub={`Ignoring ${basket.distressedCount} dead/collapsed pools`}
              tone="amber"
            />
            <MetricCard
              label="Survivorship Bias Gap"
              value={fmtPct(basket.survivorshipBiasGapPct)}
              sub={`Asset B&H Gap ${fmtPct(basket.assetSurvivorshipGapPct)}`}
              tone={basket.survivorshipBiasGapPct > 0 ? 'rose' : 'amber'}
              tooltip={{
                label: 'Equal-Weighted Cohort Reconciliation',
                summary: `Survivor Asset Avg (${fmtPct(basket.survivorAssetReturnPct)}) minus Unbiased Cohort Asset Avg (${fmtPct(basket.unbiasedAssetReturnPct)}) = Asset B&H Gap (${fmtPct(basket.assetSurvivorshipGapPct)}). Dead tokens carry forward terminal NAV through latest bar.`,
                formula: 'Gap = Mean(SURVIVOR) − Mean(ALL Cohort)',
              }}
            />
            <MetricCard
              label="Dead & Collapsed Cohort"
              value={`${basket.distressedCount}/${basket.poolCount} (${basket.distressedRatePct.toFixed(0)}%)`}
              sub={
                basket.totalInactiveSolanaTracked
                  ? `${basket.deadDelistedCount} CG delisted · ${basket.totalInactiveSolanaTracked.toLocaleString()} SOL inactive`
                  : `${basket.deadDelistedCount} delisted + collapsed`
              }
              tone="rose"
            />
            <MetricCard
              label="Total Basket Cost Drag"
              value={fmtNegUsd(basket.totalCostDragUsd)}
              sub={`Fee ${fmtUsd(basket.totalFeeDragUsd)} · Slip ${fmtUsd(basket.totalSlippageDragUsd)}`}
              tone="amber"
            />
          </div>
        )}
      </div>

      {s.mode === 'single' && single && (
        <PriceSignalsChart equityCurve={single.equityCurve} trades={single.trades} poolName={single.poolName} />
      )}

      <EquityDrawdownChart data={chartData} mode={s.mode} loading={s.loading} />

      {s.mode === 'single' && s.data?.walkForward && s.data?.sensitivity && (
        <ValidationStabilityPanel
          walkForward={s.data.walkForward}
          sensitivity={s.data.sensitivity}
          liquidityNote={single?.liquidityAssumptionNote}
        />
      )}

      {s.mode === 'single' && s.data?.statistics && (
        <StatsAndRegimePanel statistics={s.data.statistics} regimes={s.data.regimes} />
      )}

      {s.mode === 'single' && single && (
        <TradeAuditTable
          result={single}
          pool={s.data?.pool}
          benchmarks={s.data?.benchmarks}
          activeStrategy={s.strategy}
          onSelectStrategy={s.setStrategy}
        />
      )}

      {s.mode === 'basket' && basket && (
        <CohortBreakdownTable
          basket={basket}
          timeframe={s.data?.timeframe || '1d (90d)'}
          onSelectPool={(addr) => {
            s.setMode('single');
            s.setPoolAddress(addr);
          }}
          onRemoveCustomPool={(addr) => s.setCustomPools((prev) => prev.filter((x) => x !== addr))}
          onInspectLp={onInspectLp}
          onAuditExecution={onAuditExecution}
        />
      )}
    </div>
  );
}
