'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { EquitySeriesPoint } from '@/components/charts/EquityDrawdownChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { SavedPresetsBar } from '@/components/ui/SavedPresetsBar';
import { feeOnlyBreakEvenPct } from '@/domain/backtest/friction';
import { fmtPct, fmtUsd } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_POOLS } from '@/domain/shared/presets';
import { updateCurrentBasket } from '@/features/shared/briefSnapshot';
import { SampleSummary } from './SampleSummary';
import { BacktestHeroKpiRail } from './BacktestHeroKpiRail';
import { CohortAuditPanel } from './CohortAuditPanel';
import { BacktestParamGrid } from './BacktestParamGrid';
import { CohortBreakdownTable } from './CohortBreakdownTable';
import { CohortControls } from './CohortControls';
import { StatsAndRegimePanel } from './StatsAndRegimePanel';
import { TradeAuditTable } from './TradeAuditTable';
import { useBacktestState } from './useBacktestState';
import { ValidationStabilityPanel } from './ValidationStabilityPanel';

const EquityDrawdownChart = dynamic(
  () => import('@/components/charts/EquityDrawdownChart').then(m => m.EquityDrawdownChart),
  { loading: () => <div className="h-72 p-2 text-xs text-tq-muted" role="status">Drawing equity curve…</div> }
);
const PriceSignalsChart = dynamic(() => import('@/components/charts/PriceSignalsChart').then(m => m.PriceSignalsChart));

export function BacktesterTab({
  selectedPoolOverride,
  initialPermalink,
  isActive = true,
  ready = true,
  onInspectLp,
  onAuditExecution,
}: {
  selectedPoolOverride?: string | null;
  initialPermalink?: TailQuantPermalinkState | null;
  isActive?: boolean;
  ready?: boolean;
  onInspectLp?: (mint: string) => void;
  onAuditExecution?: (mint: string, pool: string) => void;
}) {
  const s = useBacktestState(selectedPoolOverride, initialPermalink, ready);
  const feeMove = feeOnlyBreakEvenPct(s.feeBps);
  const single = s.data?.mode === 'single' ? s.data.result : undefined;
  const meta = s.data?.singleMeta;
  const basket = s.data?.mode === 'basket' ? s.data.basket : undefined;

  React.useEffect(() => {
    updateCurrentBasket(s.loading ? undefined : basket);
    return () => updateCurrentBasket();
  }, [basket, s.loading]);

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
        survivorEquity: pt.survivorEquity ?? undefined,
        drawdownPct: pt.drawdownPct,
      }));
    }
    return [];
  }, [s.mode, single, basket]);

  const bhBenchmark = single ? s.data?.benchmarks?.find((b) => b.strategy === 'buy_and_hold') : undefined;

  return (
    <div className="space-y-2.5">
      <CohortControls
        canExport={!s.loading && Boolean(s.data)}
        mode={s.mode}
        setMode={s.setMode}
        customInput={s.customInput}
        setCustomInput={s.setCustomInput}
        customNote={s.customNote}
        searchQuery={s.searchQuery}
        setSearchQuery={s.setSearchQuery}
        searchResults={s.searchResults}
        setSearchResults={s.setSearchResults}
        searching={s.searching}
        onSearch={() => void s.handleSearch()}
        onAddCustomPool={s.addCustomCohortPool}
        setPoolAddress={s.setPoolAddress}
        onExportCsv={s.handleExportCsv}
        onExportJson={s.handleExportJson}
        onExportBundle={s.handleExportBundle}
        isActive={isActive}
        permalinkState={s.invalid ? undefined : {
          tab: 'backtester',
          mode: s.mode,
          pool: s.mode === 'single' ? s.poolAddress : undefined,
          strategy: s.strategy,
          timeframe: s.mode === 'basket' ? 'day' : s.timeframe,
          customPools: s.customPools,
          timing: s.executionTiming,
          cap: s.capital,
          fee: s.feeBps,
          sl: s.stopLossPct,
          mult: s.stressMultiplier,
        }}
      />

      {s.mode === 'basket' && s.customPools.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {s.customPools.map(address => <button type="button" key={address} className="min-h-11 px-2 text-tq-info lg:min-h-7"
            onClick={() => s.setCustomPools(prev => prev.filter(a => a !== address))}>
            Remove {address.slice(0, 6)}…{address.slice(-4)} {s.data?.customPoolsRejected?.includes(address) && '(excluded)'}
          </button>)}
        </div>
      )}
      {s.error && !s.invalid && <ErrorBanner message={s.error} onRetry={() => void s.runFetch()} />}

      {/* Chart-First 8/4 Asymmetric Workstation Stage */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
        <div className="contents lg:block lg:min-w-0 lg:space-y-2.5 lg:col-span-8">
          <div className="rounded-md border border-tq-border bg-tq-surface p-3">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 border-b border-tq-border pb-1.5">
              {basket ? <SampleSummary basket={basket} verify /> : (
                <div role="status">
                  <div className="text-xs text-tq-muted">{single?.poolName ?? 'Solana backtest'}</div>
                  <h2 className="font-display tnum text-2xl font-bold text-tq-ink-strong">
                    {single ? `${fmtUsd(single.netPnlUsd)} net (${fmtPct(single.netReturnPct)})`
                      : s.invalid ? 'Check your settings' : s.error ? 'Results unavailable' : 'Loading CoinGecko candles…'}
                  </h2>
                  {single && meta && (
                    <p className="mt-1 text-xs text-tq-muted">
                      {s.data?.stale && <strong className="text-tq-warn">Stale inputs · </strong>}
                      {single.barCount} × {meta.actual.aggregate}{meta.actual.timeframe[0]} bars · {meta.slippageMultiplier}× impact · {fmtUsd(single.totalCostDragUsd)} modeled costs.
                      {meta.fallback && <strong className="text-tq-warn">
                        {' '}{meta.fallback === 'daily'
                          ? 'Daily fallback: fewer than 15 requested ' + meta.requested.aggregate + 'h bars.'
                          : meta.fallback === 'daily-unavailable'
                            ? 'Short history. Daily fallback unavailable.'
                            : 'Short history. Daily bars did not extend the sample.'}
                      </strong>}
                    </p>
                  )}
                  {s.invalid && <p className="mt-1 text-xs text-tq-warn">{s.invalid} Run and export paused.</p>}
                  {!single && s.loading && !s.error && (
                    <p className="mt-1 max-w-prose text-xs leading-relaxed text-tq-muted">
                      {feeMove === null ? 'Pool fees are pending.' :
                        <>At {s.feeBps} bps per side, a round trip needs a <strong className="text-tq-ink">{feeMove.toFixed(4)}% price rise</strong> to cover fees alone. Slippage raises that threshold.</>}
                      {' '}{s.mode === 'basket' ? 'Checking which histories can be included. Net return pending.' : 'Net return pending.'}
                    </p>
                  )}
                </div>
              )}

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

            {s.data && <EquityDrawdownChart data={chartData} mode={s.mode} />}
          </div>

          {s.mode === 'single' && single && (
            <PriceSignalsChart equityCurve={single.equityCurve} trades={single.trades} poolName={single.poolName} />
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

        {/* Unified Right Hairline Inspector Sidebar: KPIs + Parameters + Presets */}
        <aside className="order-1 min-w-0 lg:order-none lg:col-span-4">
          <div
            data-tour="backtester-kpi"
            className="divide-y divide-tq-border rounded-md border border-tq-border bg-tq-surface"
          >
            <BacktestHeroKpiRail
              mode={s.mode}
              single={single}
              basket={basket}
              bhBenchmark={bhBenchmark}
              stressMultiplier={s.stressMultiplier}
            />

            <BacktestParamGrid
              mode={s.mode}
              strategy={s.strategy}
              setStrategy={s.setStrategy}
              timeframe={s.timeframe}
              setTimeframe={s.setTimeframe}
              executionTiming={s.executionTiming}
              setExecutionTiming={s.setExecutionTiming}
              fields={s.fields}
              onEdit={s.onEdit}
              stressMultiplier={s.stressMultiplier}
              setStressMultiplier={s.setStressMultiplier}
              loading={s.loading}
              onRun={() => void s.runFetch(undefined, true)}
            />

            {s.mode === 'single' && (
              <div className="p-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-tq-muted">Benchmark Pools</div>
                <div className="flex flex-wrap gap-1">
                  {PRESET_POOLS.map((pool) => (
                    <button
                      key={pool.address}
                      type="button"
                      onClick={() => {
                        s.setPoolAddress(pool.address);
                        s.setSearchQuery(pool.address);
                      }}
                      className={`min-h-[44px] rounded border px-2 py-0.5 text-[11px] font-medium lg:min-h-0 ${
                        s.poolAddress === pool.address
                          ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                          : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
                      }`}
                    >
                      {pool.pair}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {s.mode === 'single' && <div className="px-3 pb-2.5">
              <SavedPresetsBar
                kind="pool"
                currentValue={s.poolAddress}
                defaultLabel={PRESET_POOLS.find((x) => x.address === s.poolAddress)?.pair}
                onSelectValue={(val) => {
                  s.setMode('single');
                  s.setPoolAddress(val);
                  s.setSearchQuery(val);
                }}
              />
            </div>}

            <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 text-[11px] text-tq-muted">
              <span>
                {s.mode === 'basket' && basket
                  ? `${basket.poolCount} pools · Terminal NAV carried forward`
                  : s.data?.walkForward?.isValid === false ? 'Walk-Forward N/A · DSR & CF mVaR'
                  : 'Walk-Forward 60/40 OOS · DSR & CF mVaR'}
              </span>
              <Link
                href="/methodology"
                className="inline-flex min-h-[44px] items-center font-medium text-tq-info hover:underline lg:min-h-0"
              >
                Equations →
              </Link>
            </div>
          </div>

          {s.mode === 'basket' && basket && <CohortAuditPanel basket={basket} />}
        </aside>
      </div>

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
    </div>
  );
}
