'use client';

import React from 'react';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPct, fmtPp } from '@/domain/shared/format';

export function CohortAuditPanel({ basket }: { basket: BasketBacktestResult }) {
  const diag = basket.diagnostics;
  const outlier = diag?.topAssetOutlier ?? null;
  const align = diag?.windowAlignment;
  const hasSurvivors = basket.survivorCount > 0;
  const showOutlierAlert =
    Boolean(outlier) &&
    outlier !== null &&
    outlier.gapWithoutOutlierPp !== null &&
    Math.abs(outlier.impactOnGapPp) >= 10;

  return (
    <div className="divide-y divide-tq-border border-t border-tq-border text-[11px]">
      <div className="px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="font-semibold text-tq-ink-strong">
            Cohort Diagnostics &amp; Outlier Check
          </span>
          <span className="tnum text-[10px] text-tq-muted">Unweighted Mean · pp</span>
        </div>

        <div className="space-y-1.5 leading-relaxed text-tq-muted">
          {!hasSurvivors ? (
            <p className="text-tq-warn">
              0 surviving pools in this cohort. Survivorship Bias Gap and Asset B&amp;H Gap
              are reported as <span className="font-semibold text-tq-ink">N/A</span> instead of 0.00 pp.
            </p>
          ) : showOutlierAlert && outlier && outlier.gapWithoutOutlierPp !== null ? (
            <p className="tnum">
              <span className="font-semibold text-tq-warn">Outlier skew:</span>{' '}
              <span className="font-semibold text-tq-ink">{outlier.poolName}</span> (
              {fmtPct(outlier.underlyingReturnPct)}) shifts Asset B&amp;H Gap by{' '}
              <span className="font-semibold text-tq-ink">{fmtPp(outlier.impactOnGapPp)}</span>{' '}
              (ex-outlier: {fmtPp(outlier.gapWithoutOutlierPp)}). Arithmetic mean preserved without clipping.
            </p>
          ) : (
            <p>
              Asset B&amp;H Gap is computed in percentage points (pp) as Survivor Asset Mean minus
              All-Cohort Asset Mean without clipping or median substitution.
            </p>
          )}

          {align && align.misalignedPoolCount > 0 && (
            <p className="tnum">
              <span className="font-semibold text-tq-ink">Window alignment:</span>{' '}
              {align.misalignedPoolCount}/{basket.poolCount} pools ended &gt;7d early or span
              divergent historical dates
              {align.shortHistoryPoolCount > 0
                ? ` (${align.shortHistoryPoolCount} with <30 bars)`
                : ''}
              ; dead terminal NAV is carried forward to the latest live bar.
            </p>
          )}

          {align && align.tinyStartPricePoolCount > 0 && (
            <p className="tnum">
              <span className="font-semibold text-tq-ink">Low-price base:</span>{' '}
              {align.tinyStartPricePoolCount} pool
              {align.tinyStartPricePoolCount === 1 ? '' : 's'} started below $0.001, where small
              absolute moves produce large percentage swings.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1 px-3 py-2.5 text-[10px] leading-relaxed text-tq-muted">
        <div className="font-semibold text-tq-ink">Data vs Model vs Execution</div>
        <div>
          <span className="font-semibold text-tq-pos">Source:</span> CoinGecko OHLCV &amp;{' '}
          <span className="tq-code">status=inactive</span> directory.
        </div>
        <div>
          <span className="font-semibold text-tq-info">Model:</span> Bar-close / next-open fills,
          fee + reserve-impact drag, equal-weighted cohort math.
        </div>
        <div>
          <span className="font-semibold text-tq-warn">Reality:</span> No sub-block MEV simulation;
          verify live Jupiter depth on Desk 3 before sizing.
        </div>
      </div>
    </div>
  );
}
