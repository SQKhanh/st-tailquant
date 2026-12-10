'use client';

import React from 'react';
import { fmtNum, fmtUsd } from '@/domain/shared/format';
import type { SlippageTierPoint } from '@/domain/shared/types';

export function SlippageCurveChart({ tiers }: { tiers: SlippageTierPoint[] }) {
  const valid = tiers.filter(
    (t): t is SlippageTierPoint & { slippageBps: number } =>
      !t.error && !t.unroutable && t.slippageBps !== null && Number.isFinite(t.slippageBps)
  );
  const unroutable = tiers.filter((t) => t.unroutable || t.error || t.slippageBps === null);
  if (valid.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-1 rounded-lg border border-tq-border bg-tq-surface-alt px-4 text-center text-xs text-tq-muted">
        <span>
          {unroutable.length > 0
            ? 'Unroutable on Jupiter at tested notionals.'
            : 'Waiting for live Jupiter quotes...'}
        </span>
        {unroutable[0]?.errorReason && (
          <span className="text-[11px] text-rose-400">{unroutable[0].errorReason}</span>
        )}
      </div>
    );
  }

  const width = 620;
  const height = 210;
  const padL = 52;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxBps = Math.max(35, ...valid.map((t) => Math.max(0, t.slippageBps) * 1.15));
  const yAt = (bps: number) => padT + (1 - Math.max(0, bps) / maxBps) * plotH;
  const barW = Math.min(72, (plotW / valid.length) * 0.52);

  return (
    <div className="min-w-0 rounded-lg border border-tq-border bg-tq-surface-alt p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-tq-ink">
          Jupiter Size-Induced Market Impact vs $100 Baseline (bps)
        </span>
        <span className="font-mono-num text-[11px] text-amber-400">
          Dashed line = 25 bps TWAP split threshold
          {unroutable.length > 0 ? ` · ${unroutable.length} unroutable` : ''}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-full overflow-hidden">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = t * maxBps;
          const y = yAt(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--tq-chart-grid)" strokeWidth="1" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="var(--tq-muted)" className="font-mono-num text-[10px]">
                {fmtNum(val, 0)}
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          x2={width - padR}
          y1={yAt(25)}
          y2={yAt(25)}
          stroke="var(--tq-warn)"
          strokeWidth="1.3"
          strokeDasharray="5 4"
        />

        {valid.map((t, idx) => {
          const cx = padL + ((idx + 0.5) / valid.length) * plotW;
          const posBps = Math.max(0, t.slippageBps);
          const y = yAt(posBps);
          const h = Math.max(3, padT + plotH - y);
          const color = posBps > 50 ? 'var(--tq-neg)' : posBps > 25 ? 'var(--tq-warn)' : 'var(--tq-pos)';

          return (
            <g key={t.orderUsd}>
              <rect x={cx - barW / 2} y={y} width={barW} height={h} rx="3" fill={color} fillOpacity="0.88" />
              <text x={cx} y={y - 6} textAnchor="middle" fill="var(--tq-ink)" className="font-mono-num text-[10px]">
                {t.slippageBps.toFixed(1)} bps
              </text>
              <text x={cx} y={height - 12} textAnchor="middle" fill="var(--tq-muted)" className="font-mono-num text-[11px]">
                {fmtUsd(t.orderUsd, true)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
