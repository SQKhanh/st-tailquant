'use client';

import React from 'react';
import { BarChart3, ShieldAlert } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  RegimeAttributionRow,
  StrategyValidationStatistics,
} from '@/domain/backtest/statistics';
import { formatSignedUsd } from '@/domain/shared/format';

function trackRecordText(s: StrategyValidationStatistics) {
  switch (s.minTrlStatus) {
    case 'unattainable': return 'N/A · Sharpe must exceed the trial benchmark.';
    case 'out-of-range': return 'Out of range · too many periods to count safely.';
    case 'finite': return s.minTrlBars.toLocaleString('en-US') + ' return periods';
    default: return 'N/A · requires trades, varying returns and valid data.';
  }
}

function cadence(periods: number | null) {
  if (!periods) return null;
  const seconds = Math.round(365 * 86400 / periods);
  const interval = seconds % 86400 === 0 ? seconds / 86400 + 'd'
    : seconds % 3600 === 0 ? seconds / 3600 + 'h' : seconds % 60 === 0 ? seconds / 60 + 'm' : seconds + 's';
  return 'Median interval: ' + interval;
}

export function StatsAndRegimePanel({
  statistics,
  regimes = [],
}: {
  statistics: StrategyValidationStatistics;
  regimes?: RegimeAttributionRow[];
}) {
  const unavailable = statistics.dsrVerdict === 'N_A';
  const dsrTextCls =
    unavailable
      ? 'text-tq-muted'
      : statistics.dsrVerdict === 'GENUINE_EDGE'
        ? 'text-tq-pos'
        : statistics.dsrVerdict === 'BORDERLINE'
          ? 'text-tq-warn'
          : 'text-tq-neg';

  const sampleLabel = statistics.minTrlStatus !== 'finite'
    ? 'Not established'
    : statistics.isSampleSufficient ? 'Sufficient' : 'Short history';

  const regimeColor = (regime: RegimeAttributionRow['regime']) => {
    if (regime === 'TRENDING') return 'text-tq-info';
    if (regime === 'HIGH_VOL_CRASH') return 'text-tq-neg';
    return 'text-tq-pos';
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <ShieldAlert className="h-4 w-4 text-tq-info" />
            Deflated Sharpe &amp; Cornish-Fisher Tail Risk
            <QuantTooltip
              label="Multiple-Testing DSR, MinBTL & 4-Moment VaR/ES"
              summary="DSR discounts Sharpe for trying multiple rules. MinTRL is the minimum number of returns needed for 95% confidence if Sharpe, its trial benchmark and the return distribution stay fixed. It is not a forecast."
              formula="DSR = Φ[(SR − E[max SR]) · √(T − 1) / √(1 − γ₃·SR + ((γ₄ − 1)/4)·SR²)]"
            />
          </h3>
          <span
            className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${dsrTextCls}`}
          >
            {unavailable ? 'N/A' : statistics.dsrVerdict.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-tq-border rounded border border-tq-border bg-tq-surface-alt tnum sm:grid-cols-4 sm:divide-y-0">
          <div className="p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Deflated Sharpe (DSR)</div>
            <div
              className={`mt-1 text-sm font-bold ${
                unavailable
                  ? 'text-tq-muted'
                  : statistics.deflatedSharpeProb >= 0.75
                    ? 'text-tq-pos'
                    : statistics.deflatedSharpeProb >= 0.5
                      ? 'text-tq-warn'
                      : 'text-tq-neg'
              }`}
            >
              {unavailable ? 'N/A' : `${(statistics.deflatedSharpeProb * 100).toFixed(1)}%`}
            </div>
            <div className="text-[10px] text-tq-muted">
              {unavailable
                ? 'Insufficient evidence'
                : `PSR ${(statistics.probabilisticSharpeProb * 100).toFixed(0)}% · SR* ${statistics.expectedMaxAnnualSharpe.toFixed(2)}`}
            </div>
          </div>

          <div className="p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Returns / MinBTL</div>
            <div
              className={`mt-1 text-sm font-bold ${
                unavailable
                  ? 'text-tq-muted'
                  : statistics.isSampleSufficient
                    ? 'text-tq-pos'
                    : 'text-tq-warn'
              }`}
            >
              {unavailable
                ? `${statistics.sampleBars.toLocaleString()} / N/A`
                : `${statistics.sampleBars.toLocaleString()} / ${statistics.minBtlBars.toLocaleString()}`}
            </div>
            <div className="text-[10px] text-tq-muted">
              {unavailable
                ? 'Not testable'
                : `${statistics.minBtlYears.toFixed(2)}y min · ${sampleLabel}`}
            </div>
          </div>

          <div className="p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">CF 95% mVaR (Gauss)</div>
            <div className="mt-1 text-sm font-bold text-tq-neg">
              {statistics.cfModifiedVar95Pct.toFixed(2)}%
            </div>
            <div className="text-[10px] text-tq-muted">
              Gauss {statistics.gaussianVar95Pct.toFixed(2)}% · Hist {statistics.historicalVar95Pct.toFixed(2)}%
            </div>
          </div>

          <div className="p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">99% ES · 90% bootstrap interval</div>
            <div className="mt-1 text-xs font-bold text-tq-warn">
              [{statistics.bootstrapCvar99Ci.low.toFixed(2)}%, {statistics.bootstrapCvar99Ci.high.toFixed(2)}%]
            </div>
            <div className="text-[10px] text-tq-muted">
              Skew {statistics.skewness.toFixed(2)} · Kurt {statistics.excessKurtosis.toFixed(1)}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 tnum text-[11px] text-tq-muted">
          <span className="min-w-0 wrap-anywhere">
            <strong className="text-tq-ink">MinTRL (95%)</strong> · {trackRecordText(statistics)}
          </span>
          <span>{cadence(statistics.periodsPerYear)}</span>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 tnum text-[11px] text-tq-muted">
          <span>
            CF 99% mES: <strong className="text-tq-neg">{statistics.cfModifiedCvar99Pct.toFixed(2)}%</strong> vs Hist 99% CVaR{' '}
            <strong className="text-tq-ink">{statistics.historicalCvar99Pct.toFixed(2)}%</strong>
          </span>
          <span
            className={`rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] font-semibold ${
              statistics.maillardValid
                ? 'text-tq-pos'
                : statistics.zeroVariance
                  ? 'text-tq-muted'
                  : 'text-tq-warn'
            }`}
          >
            Maillard Monotonicity:{' '}
            {statistics.zeroVariance || statistics.maillardStatus === 'ZERO_VARIANCE_NA'
              ? 'N/A'
              : statistics.maillardValid
                ? 'VALID'
                : statistics.excessKurtosis > 3
                  ? 'HIGH-KURT FALLBACK'
                  : 'NON-MONOTONIC FALLBACK'}{' '}
            ({statistics.trialsCount} trials)
          </span>
        </div>
      </div>

      <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <BarChart3 className="h-4 w-4 text-tq-accent" />
            3-Regime Edge Attribution
            <QuantTooltip
              label="Efficiency-Ratio & High-Vol Crash Partitioning"
              summary="Uses prior bars only. After 12 bars, a decline over 2% with trailing volatility at or above its expanding 75th percentile counts as high-vol drawdown. Otherwise, after six bars, efficiency ≥ 0.35 counts as trending. Remaining bars count as chop."
            />
          </h3>
          <span className="tnum text-[10px] text-tq-muted">Net PnL by regime · opening costs in first interval</span>
        </div>

        {regimes.length > 0 ? (
          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-left text-xs tnum">
              <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-3">Regime</th>
                  <th className="py-1.5 pr-3 text-right">Bars (Share)</th>
                  <th className="py-1.5 pr-3 text-right">Net PnL</th>
                  <th className="py-1.5 pr-3 text-right">Avg Bar</th>
                  <th className="py-1.5 text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border">
                {regimes.map((r) => (
                  <tr key={r.regime}>
                    <td className="py-2 pr-3 font-sans">
                      <span
                        className={`inline-block rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-[10px] font-semibold ${regimeColor(
                          r.regime
                        )}`}
                      >
                        {r.label}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-ink">
                      {r.barCount} <span className="text-tq-muted">({r.sharePct.toFixed(0)}%)</span>
                    </td>
                    <td className={`py-2 pr-3 text-right font-semibold ${r.netPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                      {formatSignedUsd(r.netPnlUsd)}
                    </td>
                    <td className={`py-2 pr-3 text-right ${r.avgBarReturnPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                      {r.avgBarReturnPct >= 0 ? '+' : ''}
                      {r.avgBarReturnPct.toFixed(3)}%
                    </td>
                    <td className="py-2 text-right text-tq-ink">{r.winRatePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded border border-tq-border bg-tq-surface-alt p-3.5 text-xs text-tq-muted">
            Insufficient bar history to partition 3-regime attribution.
          </div>
        )}
      </div>
    </div>
  );
}
