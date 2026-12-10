'use client';

import React from 'react';
import { Activity, ShieldCheck } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type {
  BreakEvenVolatilityReport,
  DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import { fmtPct } from '@/domain/shared/format';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';

export function VolatilityAndCarryPanel({
  volEstimators,
  hedgedCarry,
}: {
  volEstimators?: VolatilityEstimatorReport;
  hedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
}) {
  if (!volEstimators && !hedgedCarry) return null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {volEstimators && (
        <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
              <Activity className="h-4 w-4 text-cyan-400" />
              Range Volatility Estimators (168h OHLCV)
              <QuantTooltip
                label="Yang-Zhang (2000) vs Close-to-Close"
                summary="Uses overnight jump variance, open-to-close drift variance, and Rogers-Satchell range variance for 14x statistical efficiency; automatically falls back to Close-to-Close when >35% of thin-pool bars have zero range."
                formula="σ²_YZ = σ²_overnight + k·σ²_open-close + (1−k)·σ²_RS"
              />
            </h3>
            <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
              volEstimators.activeEstimator === 'YANG_ZHANG'
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}>
              ACTIVE: {volEstimators.activeEstimator === 'YANG_ZHANG' ? 'YANG-ZHANG' : 'C2C FALLBACK'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 font-mono-num sm:grid-cols-4">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Close-to-Close</div>
              <div className="mt-1 text-sm font-semibold text-slate-200">
                {volEstimators.closeToClosePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500">1× baseline</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Parkinson (1980)</div>
              <div className="mt-1 text-sm font-semibold text-slate-200">
                {volEstimators.parkinsonPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500">5.2× eff · H/L</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Garman-Klass</div>
              <div className="mt-1 text-sm font-semibold text-slate-200">
                {volEstimators.garmanKlassPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500">7.4× eff · OHLC</div>
            </div>
            <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-2.5">
              <div className="text-[10px] uppercase text-cyan-300">Yang-Zhang</div>
              <div className="mt-1 text-sm font-bold text-cyan-300">
                {volEstimators.yangZhangPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-400">14× drift-invariant</div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] text-slate-400 font-mono-num">
            {volEstimators.efficiencyGainNote} ({volEstimators.barCount} bars ·{' '}
            {(volEstimators.zeroRangeBarFrac * 100).toFixed(0)}% flat H=L bars).
          </p>
        </div>
      )}

      {hedgedCarry && (
        <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Milionis Break-Even <span className="normal-case">σ*</span> &amp; 0.5× Short-Perp Carry
              <QuantTooltip
                label="Break-Even Volatility & Delta-Hedged Carry"
                summary="Computes maximum volatility σ* the pool's fees can absorb before LVR turns net carry negative, plus the hedged carry when pairing LP with a 0.5x short perpetual hedge."
                formula="σ* = √(8·FeeAPR / M·TIR);  Carry_Hedged = FeeAPR − LVR − Rebal + 0.5·Funding"
              />
            </h3>
            <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
              hedgedCarry.isCarryPositive
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
            }`}>
              {hedgedCarry.isCarryPositive ? 'VOL BUFFER POSITIVE' : 'LVR > FEE APR'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 font-mono-num sm:grid-cols-4">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] text-slate-400">
                <span className="uppercase">Break-Even </span>
                <span className="normal-case">σ*</span>
              </div>
              <div className="mt-1 text-sm font-bold text-emerald-400">
                {hedgedCarry.breakEvenVolPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-400">
                Realized {hedgedCarry.realizedVolPct.toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Unhedged Carry</div>
              <div className={`mt-1 text-sm font-semibold ${hedgedCarry.unhedgedCarryAprPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtPct(hedgedCarry.unhedgedCarryAprPct)}
              </div>
              <div className="text-[10px] text-slate-400">
                Fee {hedgedCarry.effectiveRangeFeeAprPct.toFixed(0)}% − {(hedgedCarry.annualizedLvrPct + hedgedCarry.annualizedRebalanceDragPct).toFixed(0)}%
              </div>
            </div>

            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">
                {hedgedCarry.hasDirectPerp === false ? 'Perp Hedge Status' : '0.5× Short Funding'}
              </div>
              <div className={`mt-1 text-sm font-semibold ${
                hedgedCarry.hasDirectPerp === false
                  ? 'text-slate-400'
                  : hedgedCarry.fundingCarryAprPct >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }`}>
                {hedgedCarry.hasDirectPerp === false ? 'Unhedged (No Perp)' : fmtPct(hedgedCarry.fundingCarryAprPct)}
              </div>
              <div className="text-[10px] text-slate-400">
                {hedgedCarry.hasDirectPerp === false
                  ? hedgedCarry.perpVenue
                  : `Ann. ${fmtPct(hedgedCarry.perpAnnualFundingPct)} (${hedgedCarry.perpVenue})`}
              </div>
            </div>

            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Delta-Hedged APR</div>
              <div className={`mt-1 text-sm font-bold ${hedgedCarry.deltaHedgedCarryAprPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtPct(hedgedCarry.deltaHedgedCarryAprPct)}
              </div>
              <div className="text-[10px] text-slate-400">
                Buffer {fmtPct(hedgedCarry.volCarryBufferPct)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
            <span>{hedgedCarry.hedgeNote}</span>
            <span className="rounded bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-slate-300 border border-tq-border">
              Sign rule: +funding pays short hedger; −funding deducts from short hedger
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
