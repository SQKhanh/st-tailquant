'use client';

import React from 'react';
import { BarChart3, ShieldAlert } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  RegimeAttributionRow,
  StrategyValidationStatistics,
} from '@/domain/backtest/statistics';
import { formatSignedUsd } from '@/domain/shared/format';

export function StatsAndRegimePanel({
  statistics,
  regimes = [],
}: {
  statistics: StrategyValidationStatistics;
  regimes?: RegimeAttributionRow[];
}) {
  const dsrBadgeCls =
    statistics.dsrVerdict === 'N_A'
      ? 'border-slate-500/40 bg-slate-500/15 text-slate-300'
      : statistics.dsrVerdict === 'GENUINE_EDGE'
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
        : statistics.dsrVerdict === 'BORDERLINE'
          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
          : 'border-rose-500/40 bg-rose-500/15 text-rose-300';

  const regimeBadgeCls = (regime: RegimeAttributionRow['regime']) => {
    if (regime === 'TRENDING') return 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300';
    if (regime === 'HIGH_VOL_CRASH') return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <ShieldAlert className="h-4 w-4 text-cyan-400" />
            Deflated Sharpe &amp; Cornish-Fisher Tail Risk
            <QuantTooltip
              label="Multiple-Testing DSR, MinBTL & 4-Moment VaR/ES"
              summary="Penalizes observed Sharpe against the expected maximum false discovery across tested rules (Bailey & López de Prado 2014) and expands non-normal skewness/kurtosis VaR with a Maillard (2018) monotonicity check."
              formula="DSR = Φ[(SR − E[max SR]) · √(T − 1) / √(1 − γ₃·SR + ((γ₄ − 1)/4)·SR²)]"
            />
          </h3>
          <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${dsrBadgeCls}`}>
            {statistics.dsrVerdict === 'N_A' ? 'N/A (0 TRADES)' : statistics.dsrVerdict.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 font-mono-num sm:grid-cols-4">
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Deflated Sharpe (DSR)</div>
            <div className={`mt-1 text-sm font-bold ${statistics.zeroVariance ? 'text-slate-300' : statistics.deflatedSharpeProb >= 0.75 ? 'text-emerald-400' : statistics.deflatedSharpeProb >= 0.5 ? 'text-amber-300' : 'text-rose-400'}`}>
              {statistics.zeroVariance ? 'N/A' : `${(statistics.deflatedSharpeProb * 100).toFixed(1)}%`}
            </div>
            <div className="text-[10px] text-slate-400">
              {statistics.zeroVariance
                ? '0 active trades'
                : `PSR ${(statistics.probabilisticSharpeProb * 100).toFixed(0)}% · SR* ${statistics.expectedMaxAnnualSharpe.toFixed(2)}`}
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Sample / MinBTL</div>
            <div className={`mt-1 text-sm font-bold ${statistics.zeroVariance ? 'text-slate-300' : statistics.isSampleSufficient ? 'text-emerald-400' : 'text-amber-300'}`}>
              {statistics.zeroVariance
                ? `${statistics.sampleBars.toLocaleString()} / N/A`
                : `${statistics.sampleBars.toLocaleString()} / ${statistics.minBtlBars.toLocaleString()}`}
            </div>
            <div className="text-[10px] text-slate-400">
              {statistics.zeroVariance
                ? 'No signal triggers'
                : `${statistics.minBtlYears.toFixed(2)}y min · ${statistics.isSampleSufficient ? 'Sufficient' : 'Short History'}`}
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">CF 95% mVaR (Gauss)</div>
            <div className="mt-1 text-sm font-bold text-rose-400">
              {statistics.cfModifiedVar95Pct.toFixed(2)}%
            </div>
            <div className="text-[10px] text-slate-400">
              Gauss {statistics.gaussianVar95Pct.toFixed(2)}% · Hist {statistics.historicalVar95Pct.toFixed(2)}%
            </div>
          </div>

          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Bootstrap 99% ES CI</div>
            <div className="mt-1 text-xs font-bold text-amber-300">
              [{statistics.bootstrapCvar99Ci.low.toFixed(2)}%, {statistics.bootstrapCvar99Ci.high.toFixed(2)}%]
            </div>
            <div className="text-[10px] text-slate-400">
              Skew {statistics.skewness.toFixed(2)} · Kurt {statistics.excessKurtosis.toFixed(1)}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
          <span>
            CF 99% mES: <strong className="text-rose-300">{statistics.cfModifiedCvar99Pct.toFixed(2)}%</strong> vs Hist 99% CVaR{' '}
            <strong className="text-slate-200">{statistics.historicalCvar99Pct.toFixed(2)}%</strong> · MinTRL {statistics.minTrlBars.toLocaleString()} bars
          </span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statistics.maillardValid ? 'bg-emerald-500/15 text-emerald-300' : statistics.zeroVariance ? 'bg-slate-500/15 text-slate-300' : 'bg-amber-500/15 text-amber-300'}`}>
            Maillard Monotonicity:{' '}
            {statistics.zeroVariance || statistics.maillardStatus === 'ZERO_VARIANCE_NA'
              ? 'N/A (0 Trades)'
              : statistics.maillardValid
                ? 'VALID'
                : statistics.excessKurtosis > 3
                  ? 'HIGH-KURT FALLBACK'
                  : 'NON-MONOTONIC FALLBACK'}{' '}
            ({statistics.trialsCount} trials)
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            3-Regime Edge Attribution
            <QuantTooltip
              label="Efficiency-Ratio & High-Vol Crash Partitioning"
              summary="Classifies each historical bar into Trending (ER >= 0.30), Mean-Reverting, or High-Vol Crash (>85th pct realized vol + drawdown) to test whether net strategy edge comes from genuine alpha or one-off trend luck."
            />
          </h3>
          <span className="font-mono-num text-[10px] text-slate-400">
            Net PnL partitioned by market microstructure
          </span>
        </div>

        {regimes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-num">
              <thead className="border-b border-tq-border text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-1.5 pr-3">Regime</th>
                  <th className="py-1.5 pr-3 text-right">Bars (Share)</th>
                  <th className="py-1.5 pr-3 text-right">Net PnL</th>
                  <th className="py-1.5 pr-3 text-right">Avg Bar</th>
                  <th className="py-1.5 text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {regimes.map((r) => (
                  <tr key={r.regime}>
                    <td className="py-2 pr-3 font-sans">
                      <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${regimeBadgeCls(r.regime)}`}>
                        {r.label}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">
                      {r.barCount} <span className="text-slate-500">({r.sharePct.toFixed(0)}%)</span>
                    </td>
                    <td className={`py-2 pr-3 text-right font-semibold ${r.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatSignedUsd(r.netPnlUsd)}
                    </td>
                    <td className={`py-2 pr-3 text-right ${r.avgBarReturnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {r.avgBarReturnPct >= 0 ? '+' : ''}
                      {r.avgBarReturnPct.toFixed(3)}%
                    </td>
                    <td className="py-2 text-right text-slate-300">{r.winRatePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-4 text-xs text-slate-400">
            Insufficient bar history to partition 3-regime attribution.
          </div>
        )}
      </div>
    </div>
  );
}
