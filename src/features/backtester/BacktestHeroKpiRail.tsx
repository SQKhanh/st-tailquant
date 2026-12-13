'use client';

import React from 'react';
import { MetricCard } from '@/components/ui/MetricCard';
import type { BacktestResult, BasketBacktestResult, StrategyBenchmarkRow } from '@/domain/backtest/types';
import { fmtNegPct, fmtNegUsd, fmtNum, fmtPct, fmtPp, fmtUsd } from '@/domain/shared/format';

export function BacktestHeroKpiRail({
  mode,
  single,
  basket,
  bhBenchmark,
  stressMultiplier,
}: {
  mode: 'single' | 'basket';
  single?: BacktestResult;
  basket?: BasketBacktestResult;
  bhBenchmark?: StrategyBenchmarkRow;
  stressMultiplier: number;
}) {
  if (mode === 'single' && single) {
    return (
      <div className="grid grid-cols-2 divide-x divide-y divide-tq-border">
        <MetricCard
          compact
          flush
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
          compact
          flush
          label="Fee + Slippage Drag"
          value={fmtNegUsd(single.totalCostDragUsd)}
          sub={`Fee ${fmtUsd(single.feeDragUsd)} · Slip ${fmtUsd(single.slippageDragUsd)} (${stressMultiplier}x)`}
          tone="amber"
          tooltip={{
            summary: 'Pool swap fees plus dynamic AMM orderbook impact capped at 10% of TVL.',
            formula: 'Slip_bps = min(2500, (2 + 10000 × Size/TVL) × Stress)',
          }}
        />
        <MetricCard
          compact
          flush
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
          compact
          flush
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
          compact
          flush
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
          compact
          flush
          label="Win Rate / Trades"
          value={`${single.winRatePct.toFixed(1)}%`}
          sub={`${single.tradeCount} trades · PF ${
            single.profitFactor === null ? '∞ (0 Losses)' : fmtNum(single.profitFactor)
          }`}
          tone="slate"
        />
      </div>
    );
  }

  if (mode === 'basket' && basket) {
    return (
      <div className="grid grid-cols-2 divide-x divide-y divide-tq-border">
        <MetricCard
          compact
          flush
          label="All Sampled Pools · Net"
          value={fmtPct(basket.unbiasedNetReturnPct)}
          sub={`Gross ${fmtPct(basket.unbiasedGrossReturnPct)} (${basket.poolCount} pools)`}
          tone={basket.unbiasedNetReturnPct >= 0 ? 'emerald' : 'rose'}
        />
        <MetricCard
          compact
          flush
          label="Survivors Only · Net"
          value={basket.survivorCount > 0 ? fmtPct(basket.survivorOnlyNetReturnPct) : 'N/A'}
          sub={
            basket.survivorCount > 0
              ? `Excludes ${basket.distressedCount} distressed pools`
              : '0 surviving pools in cohort'
          }
          tone="amber"
        />
        <MetricCard
          compact
          flush
          label="Strategy Gap"
          value={basket.survivorCount > 0 ? fmtPp(basket.survivorshipBiasGapPct) : 'N/A'}
          sub={
            basket.survivorCount > 0
              ? `Asset B&H Gap ${fmtPp(basket.assetSurvivorshipGapPct)}`
              : 'Asset B&H Gap N/A (0 survivors)'
          }
          tone={basket.survivorshipBiasGapPct !== null && basket.survivorshipBiasGapPct > 0 ? 'rose' : 'amber'}
          tooltip={{
            summary:
              basket.survivorCount > 0
                ? `Reported in percentage points (pp): Survivor Asset Mean (${fmtPct(basket.survivorAssetReturnPct)}) − Sample Asset Mean (${fmtPct(basket.unbiasedAssetReturnPct)}) = ${fmtPp(basket.assetSurvivorshipGapPct)}. Unweighted arithmetic mean; see Cohort Diagnostics below for single-pool outlier skew.`
                : '0 surviving pools in this cohort, so Survivor-Only return and survivorship gaps are undefined (N/A).',
            formula: 'Gap (pp) = Mean(SURVIVOR) − Mean(ALL Cohort)',
          }}
        />
        <MetricCard
          compact
          flush
          label="Distressed pools"
          value={`${basket.distressedCount}/${basket.poolCount} (${basket.distressedRatePct.toFixed(0)}%)`}
          sub={
            basket.totalInactiveSolanaTracked
              ? `${basket.deadDelistedCount} CG delisted · ${basket.totalInactiveSolanaTracked.toLocaleString()} inactive`
              : `${basket.deadDelistedCount} delisted`
          }
          tone="rose"
        />
        <div className="col-span-2">
          <MetricCard
            compact
            flush
            label="Total Basket Cost Drag"
            value={fmtNegUsd(basket.totalCostDragUsd)}
            sub={`Fee ${fmtUsd(basket.totalFeeDragUsd)} · Slippage ${fmtUsd(basket.totalSlippageDragUsd)}`}
            tone="amber"
          />
        </div>
      </div>
    );
  }

  return null;
}
