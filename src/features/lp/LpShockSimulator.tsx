'use client';

import React from 'react';
import { Sliders } from 'lucide-react';
import { simulateLpScenario } from '@/domain/lp/evaluator';
import { formatSignedUsd, fmtUsd } from '@/domain/shared/format';

export function LpShockSimulator({
  capitalUsd,
  horizonDays,
  lowerPct,
  upperPct,
  shockPct,
  setShockPct,
  fullRangeFeeAprPct,
  effectiveRangeFeeAprPct,
}: {
  capitalUsd: number;
  horizonDays: number;
  lowerPct: number;
  upperPct: number;
  shockPct: number;
  setShockPct: (n: number) => void;
  fullRangeFeeAprPct: number;
  effectiveRangeFeeAprPct: number;
}) {
  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = 1 + upperPct / 100;
  const scenario = simulateLpScenario({
    capitalUsd,
    shockPct,
    lowerRatio,
    upperRatio,
    fullRangeFeeAprPct,
    effectiveRangeFeeAprPct,
    horizonDays,
  });

  return (
    <div data-tour="lp-shock" className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-tq-accent" />
          <h3 className="text-xs font-semibold text-tq-ink">
            Interactive Price-Shock Scenario Simulator ({horizonDays}d Fees + Exact IL)
          </h3>
        </div>
        <span
          className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[11px] font-semibold ${
            scenario.inRange ? 'text-tq-pos' : 'text-tq-neg'
          }`}
        >
          {scenario.inRange
            ? `IN RANGE (${scenario.priceRatio.toFixed(2)}x)`
            : `OUT OF RANGE (${scenario.priceRatio.toFixed(2)}x · 100% Single-Asset)`}
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3.5">
        <div className="min-w-[220px] flex-1">
          <div className="mb-1 flex justify-between tnum text-xs">
            <span className="text-tq-muted">Simulated Spot Price Move:</span>
            <span className={`font-semibold ${shockPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
              {shockPct >= 0 ? `+${shockPct}%` : `${shockPct}%`} ({scenario.priceRatio.toFixed(2)}x)
            </span>
          </div>
          <input aria-label="Price shock in percent"
            type="range"
            min={-80}
            max={200}
            step={5}
            value={shockPct}
            onChange={(e) => setShockPct(Number(e.target.value))}
            style={{ accentColor: 'var(--tq-accent)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[-80, -40, -20, 0, 20, 50, 200].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setShockPct(preset)}
              className={`min-h-[44px] min-w-[44px] rounded border px-2.5 py-1 tnum text-[11px] lg:min-h-0 lg:min-w-0 sm:px-2 ${
                shockPct === preset
                  ? 'border-tq-accent bg-tq-accent-soft font-semibold text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {preset >= 0 ? `+${preset}%` : `${preset}%`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-tq-border border-y border-tq-border bg-tq-surface-alt md:grid-cols-12 md:divide-x md:divide-y-0">
        <div className="p-3 md:col-span-4">
          <div className="text-[11px] font-medium text-tq-muted">Initial-Composition HODL</div>
          <div className="mt-1 tnum text-base font-semibold text-tq-ink-strong">
            {fmtUsd(scenario.clmmHodlValueUsd)}
          </div>
          <div className="tnum text-xs text-tq-muted">
            PnL:{' '}
            <span className={scenario.clmmHodlPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}>
              {formatSignedUsd(scenario.clmmHodlPnlUsd)}
            </span>{' '}
            <span className="text-[10px] text-tq-muted">· 50/50 {fmtUsd(scenario.hodlValueUsd)}</span>
          </div>
        </div>

        <div className="p-3 md:col-span-4">
          <div className="text-[11px] font-medium text-tq-muted">Full-Range CPMM (Fees + IL)</div>
          <div className="mt-1 tnum text-base font-semibold text-tq-info">
            {fmtUsd(scenario.cpmmValueUsd)}
          </div>
          <div className="tnum text-xs text-tq-muted">
            Net PnL:{' '}
            <span className={scenario.cpmmPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}>
              {formatSignedUsd(scenario.cpmmPnlUsd)}
            </span>{' '}
            · IL {formatSignedUsd(scenario.cpmmIlUsd)}
          </div>
        </div>

        <div className="p-3 md:col-span-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-tq-muted">
            <span>
              CLMM [{lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`} / {upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}]
            </span>
            <span className="tnum text-[10px]">
              {scenario.inRange ? `w/ ${horizonDays}d Fee Cushion` : '0d Shock (Halted)'}
            </span>
          </div>
          <div className={`mt-1 tnum text-base font-semibold ${scenario.clmmPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
            {fmtUsd(scenario.clmmValueUsd)}
          </div>
          <div className="tnum text-xs text-tq-muted">
            {scenario.inRange ? 'Net PnL:' : 'Instant PnL:'}{' '}
            <span className={scenario.clmmPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}>
              {formatSignedUsd(scenario.clmmPnlUsd)}
            </span>{' '}
            {scenario.inRange && `· Principal ${fmtUsd(scenario.clmmInstantValueUsd)} `}
            · IL {formatSignedUsd(scenario.clmmIlUsd)}
          </div>
          {!scenario.inRange && (
            <div className="mt-1 tnum text-[10px] text-tq-muted">
              0d fees accrued · {horizonDays}d in-range cushion ({formatSignedUsd(scenario.clmmMaxFeeCushionUsd)}) lost on breach
            </div>
          )}
        </div>
      </div>

      <div
        className={`mt-2.5 border-l-2 bg-tq-surface-alt px-3 py-2 tnum text-[11px] ${
          scenario.clmmBasePct >= 99.9
            ? 'border-l-2 border-l-[var(--tq-neg)] text-tq-neg'
            : scenario.clmmQuotePct >= 99.9
              ? 'border-l-2 border-l-[var(--tq-warn)] text-tq-warn'
              : 'border-l-[var(--tq-info)] text-tq-info'
        }`}
      >
        CLMM Inventory Composition at {scenario.priceRatio.toFixed(2)}x: {scenario.compositionAlert}
      </div>
    </div>
  );
}
