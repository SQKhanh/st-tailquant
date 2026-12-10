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
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {volEstimators && (
        <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
              <Activity className="h-4 w-4 text-tq-info" />
              Range Volatility Estimators (168h OHLCV)
              <QuantTooltip
                label="Yang-Zhang (2000) vs Close-to-Close"
                summary="Uses overnight jump variance, open-to-close drift variance, and Rogers-Satchell range variance for 14x statistical efficiency; automatically falls back to Close-to-Close when >35% of thin-pool bars have zero range."
                formula="σ²_YZ = σ²_overnight + k·σ²_open-close + (1−k)·σ²_RS"
              />
            </h3>
            <span
              className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${
                volEstimators.activeEstimator === 'YANG_ZHANG' ? 'text-tq-info' : 'text-tq-warn'
              }`}
            >
              ACTIVE: {volEstimators.activeEstimator === 'YANG_ZHANG' ? 'YANG-ZHANG' : 'C2C FALLBACK'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 tnum sm:grid-cols-4">
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Close-to-Close</div>
              <div className="mt-1 text-sm font-semibold text-tq-ink">
                {volEstimators.closeToClosePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-tq-muted">1× baseline</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Parkinson (1980)</div>
              <div className="mt-1 text-sm font-semibold text-tq-ink">
                {volEstimators.parkinsonPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-tq-muted">5.2× eff · H/L</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Garman-Klass</div>
              <div className="mt-1 text-sm font-semibold text-tq-ink">
                {volEstimators.garmanKlassPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-tq-muted">7.4× eff · OHLC</div>
            </div>
            <div className="rounded border border-tq-accent bg-tq-accent-soft p-2.5">
              <div className="text-[11px] font-semibold text-tq-accent">Yang-Zhang</div>
              <div className="mt-1 text-sm font-bold text-tq-accent">
                {volEstimators.yangZhangPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-tq-muted">14× drift-invariant</div>
            </div>
          </div>

          <p className="mt-2.5 tnum text-[11px] text-tq-muted">
            {volEstimators.efficiencyGainNote} ({volEstimators.barCount} bars ·{' '}
            {(volEstimators.zeroRangeBarFrac * 100).toFixed(0)}% flat H=L bars).
          </p>
        </div>
      )}

      {hedgedCarry && (
        <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
              <ShieldCheck className="h-4 w-4 text-tq-pos" />
              Milionis Break-Even σ* &amp; 0.5× Short-Perp Carry
              <QuantTooltip
                label="Break-Even Volatility & Delta-Hedged Carry"
                summary="Computes maximum volatility σ* the pool's fees can absorb before LVR turns net carry negative, plus the hedged carry when pairing LP with a 0.5x short perpetual hedge."
                formula="σ* = √(8·FeeAPR / M·TIR);  Carry_Hedged = FeeAPR − LVR − Rebal + 0.5·Funding"
              />
            </h3>
            <span
              className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${
                hedgedCarry.isCarryPositive ? 'text-tq-pos' : 'text-tq-neg'
              }`}
            >
              {hedgedCarry.isCarryPositive ? 'VOL BUFFER POSITIVE' : 'LVR > FEE APR'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 tnum sm:grid-cols-4">
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Break-Even σ*</div>
              <div className="mt-1 text-sm font-bold text-tq-pos">
                {hedgedCarry.breakEvenVolPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-tq-muted">
                Realized {hedgedCarry.realizedVolPct.toFixed(1)}%
              </div>
            </div>

            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Unhedged Carry</div>
              <div className={`mt-1 text-sm font-semibold ${hedgedCarry.unhedgedCarryAprPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                {fmtPct(hedgedCarry.unhedgedCarryAprPct)}
              </div>
              <div className="text-[10px] text-tq-muted">
                Fee {hedgedCarry.effectiveRangeFeeAprPct.toFixed(0)}% − {(hedgedCarry.annualizedLvrPct + hedgedCarry.annualizedRebalanceDragPct).toFixed(0)}%
              </div>
            </div>

            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">
                {hedgedCarry.hasDirectPerp === false ? 'Perp Hedge Status' : '0.5× Short Funding'}
              </div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  hedgedCarry.hasDirectPerp === false
                    ? 'text-tq-muted'
                    : hedgedCarry.fundingCarryAprPct >= 0
                      ? 'text-tq-pos'
                      : 'text-tq-neg'
                }`}
              >
                {hedgedCarry.hasDirectPerp === false ? 'Unhedged (No Perp)' : fmtPct(hedgedCarry.fundingCarryAprPct)}
              </div>
              <div className="text-[10px] text-tq-muted">
                {hedgedCarry.hasDirectPerp === false
                  ? hedgedCarry.perpVenue
                  : `Ann. ${fmtPct(hedgedCarry.perpAnnualFundingPct)} (${hedgedCarry.perpVenue})`}
              </div>
            </div>

            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Delta-Hedged APR</div>
              <div className={`mt-1 text-sm font-bold ${hedgedCarry.deltaHedgedCarryAprPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                {fmtPct(hedgedCarry.deltaHedgedCarryAprPct)}
              </div>
              <div className="text-[10px] text-tq-muted">
                Buffer {fmtPct(hedgedCarry.volCarryBufferPct)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 tnum text-[11px] text-tq-muted">
            <span>{hedgedCarry.hedgeNote}</span>
            <span className="rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] text-tq-ink">
              Sign rule: +funding pays short hedger; −funding deducts from short hedger
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
