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
    <div data-tour="lp-shock" className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-cyan-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Interactive Price-Shock Scenario Simulator ({horizonDays}d Fees + Exact IL)
          </h3>
        </div>
        <span
          className={`rounded px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
            scenario.inRange ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
          }`}
        >
          {scenario.inRange
            ? `IN RANGE (${scenario.priceRatio.toFixed(2)}x)`
            : `OUT OF RANGE (${scenario.priceRatio.toFixed(2)}x · 100% Single-Asset)`}
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-4">
        <div className="min-w-[220px] flex-1">
          <div className="mb-1 flex justify-between font-mono-num text-xs">
            <span className="text-slate-400">Simulated Spot Price Move:</span>
            <span className={shockPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {shockPct >= 0 ? `+${shockPct}%` : `${shockPct}%`} ({scenario.priceRatio.toFixed(2)}x)
            </span>
          </div>
          <input
            type="range"
            min={-80}
            max={200}
            step={5}
            value={shockPct}
            onChange={(e) => setShockPct(Number(e.target.value))}
            className="h-11 min-h-[44px] w-full cursor-pointer accent-emerald-400 lg:h-auto lg:min-h-0"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[-80, -40, -20, 0, 20, 50, 200].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setShockPct(preset)}
              className={`min-h-[44px] min-w-[44px] rounded border px-2.5 py-1 font-mono-num text-[11px] lg:min-h-0 lg:min-w-0 sm:px-2 ${
                shockPct === preset
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                  : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
              }`}
            >
              {preset >= 0 ? `+${preset}%` : `${preset}%`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
          <div className="text-[11px] uppercase text-slate-400">Initial-Composition HODL</div>
          <div className="mt-1 font-mono-num text-base font-semibold text-slate-100">
            {fmtUsd(scenario.clmmHodlValueUsd)}
          </div>
          <div className="font-mono-num text-xs text-slate-400">
            PnL:{' '}
            <span className={scenario.clmmHodlPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatSignedUsd(scenario.clmmHodlPnlUsd)}
            </span>{' '}
            <span className="text-[10px] text-slate-500">· 50/50 {fmtUsd(scenario.hodlValueUsd)}</span>
          </div>
        </div>
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
          <div className="text-[11px] uppercase text-slate-400">Full-Range CPMM (Fees + IL)</div>
          <div className="mt-1 font-mono-num text-base font-semibold text-cyan-300">
            {fmtUsd(scenario.cpmmValueUsd)}
          </div>
          <div className="font-mono-num text-xs text-slate-400">
            Net PnL:{' '}
            <span className={scenario.cpmmPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatSignedUsd(scenario.cpmmPnlUsd)}
            </span>{' '}
            · IL {formatSignedUsd(scenario.cpmmIlUsd)}
          </div>
        </div>
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
          <div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
            <span>
              CLMM [{lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`} / {upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}]
            </span>
            <span className="font-mono-num text-[10px] text-slate-500">
              {scenario.inRange ? `w/ ${horizonDays}d Fee Cushion` : '0d Shock (Halted)'}
            </span>
          </div>
          <div className={`mt-1 font-mono-num text-base font-semibold ${scenario.clmmPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
            {fmtUsd(scenario.clmmValueUsd)}
          </div>
          <div className="font-mono-num text-xs text-slate-400">
            {scenario.inRange ? 'Net PnL:' : 'Instant PnL:'}{' '}
            <span className={scenario.clmmPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatSignedUsd(scenario.clmmPnlUsd)}
            </span>{' '}
            {scenario.inRange && `· Principal ${fmtUsd(scenario.clmmInstantValueUsd)} `}
            · IL {formatSignedUsd(scenario.clmmIlUsd)}
          </div>
          {!scenario.inRange && (
            <div className="mt-1 font-mono-num text-[10px] text-slate-500">
              0d fees accrued · {horizonDays}d in-range cushion ({formatSignedUsd(scenario.clmmMaxFeeCushionUsd)}) lost on breach
            </div>
          )}
        </div>
      </div>

      <div
        className={`mt-3 rounded-lg border px-3 py-2 font-mono-num text-[11px] ${
          scenario.clmmBasePct >= 99.9
            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
            : scenario.clmmQuotePct >= 99.9
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              : 'border-tq-border bg-tq-surface-alt text-cyan-300'
        }`}
      >
        CLMM Inventory Composition at {scenario.priceRatio.toFixed(2)}x: {scenario.compositionAlert}
      </div>
    </div>
  );
}
