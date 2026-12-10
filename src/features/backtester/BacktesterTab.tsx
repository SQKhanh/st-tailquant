'use client';

import React, { useMemo } from 'react';
import {
  EquityDrawdownChart,
  type EquitySeriesPoint,
} from '@/components/charts/EquityDrawdownChart';
import { PriceSignalsChart } from '@/components/charts/PriceSignalsChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { fmtPct, fmtUsd } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { BacktestHeroKpiRail } from './BacktestHeroKpiRail';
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
    <div className="space-y-3">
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

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <div className="rounded-md border border-tq-border bg-tq-surface p-3">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 border-b border-tq-border pb-2">
              <div>
                <div className="text-[11px] font-medium text-tq-muted">
                  {s.mode === 'basket'
                    ? 'Equal-Weighted Survivorship Illusion Verdict'
                    : `${single?.poolName ?? 'Pool'} Realized Audit Verdict`}
                </div>
                <h2 className="font-display tnum text-2xl font-bold text-tq-ink-strong sm:text-[26px]">
                  {s.mode === 'basket' && basket
                    ? `Gap ${fmtPct(basket.survivorshipBiasGapPct)} (${fmtPct(basket.unbiasedNetReturnPct)} Net)`
                    : single
                      ? `${fmtUsd(single.netPnlUsd)} (${fmtPct(single.netReturnPct)})`
                      : 'Running Cohort Telemetry...'}
                </h2>
              </div>

              {s.mode === 'single' && s.data?.pool?.baseMint && (onInspectLp || onAuditExecution) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {onInspectLp && (
                    <button
                      type="button"
                      onClick={() => onInspectLp(s.data!.pool!.baseMint)}
                      className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-medium text-tq-info hover:border-tq-accent lg:min-h-0"
                    >
                      Stress {s.data.pool.baseSymbol} in LP Planner →
                    </button>
                  )}
                  {onAuditExecution && (
                    <button
                      type="button"
                      onClick={() => onAuditExecution(s.data!.pool!.baseMint, s.data!.pool!.address)}
                      className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-medium text-tq-pos hover:border-tq-accent lg:min-h-0"
                    >
                      Audit {s.data.pool.baseSymbol} Execution Depth →
                    </button>
                  )}
                </div>
              )}
            </div>

            <EquityDrawdownChart data={chartData} mode={s.mode} loading={s.loading} />
          </div>
        </div>

        <div data-tour="backtester-kpi" className="min-w-0 lg:col-span-4">
          <BacktestHeroKpiRail
            mode={s.mode}
            single={single}
            basket={basket}
            bhBenchmark={bhBenchmark}
            stressMultiplier={s.stressMultiplier}
          />
        </div>
      </div>

      {s.mode === 'single' && single && (
        <PriceSignalsChart equityCurve={single.equityCurve} trades={single.trades} poolName={single.poolName} />
      )}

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
