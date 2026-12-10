'use client';

import React from 'react';
import type { ExitLadderRow } from '@/domain/execution/types';
import { fmtUsd } from '@/domain/shared/format';

export function ExecutionFrontierChart({ rows }: { rows: ExitLadderRow[] }) {
  const validRows = (rows || []).filter((r) => !r.unroutable && r.estimatedSlippageBps !== null);
  if (validRows.length === 0) return null;

  const width = 640;
  const height = 220;
  const padL = 62;
  const padR = 24;
  const padT = 30;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxCost =
    Math.max(10, ...validRows.map((r) => Math.max(r.worstCase90CostUsd, r.totalSlippageCostUsd))) * 1.15;
  const yAt = (v: number) => padT + (1 - Math.max(0, v) / maxCost) * plotH;
  const row1x = validRows.find((r) => r.clips === 1) ?? validRows[0];
  const yBaseline = yAt(row1x.totalSlippageCostUsd);

  const upperBandPts = validRows.map(
    (r, idx) => `${padL + ((idx + 0.5) / validRows.length) * plotW},${yAt(r.worstCase90CostUsd)}`
  );
  const lowerBandPts = [...validRows]
    .reverse()
    .map(
      (r, rIdx) =>
        `${padL + ((validRows.length - 1 - rIdx + 0.5) / validRows.length) * plotW},${yAt(r.bestCase90CostUsd)}`
    );
  const conePolygon = [...upperBandPts, ...lowerBandPts].join(' ');
  const expectedPath = validRows
    .map(
      (r, idx) =>
        `${idx === 0 ? 'M' : 'L'}${(padL + ((idx + 0.5) / validRows.length) * plotW).toFixed(1)},${yAt(r.totalSlippageCostUsd).toFixed(1)}`
    )
    .join(' ');

  return (
    <div className="min-w-0 rounded border border-tq-border bg-tq-surface-alt p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-tq-ink">
          Almgren-Chriss Execution Frontier: Expected Impact vs 90% Price Drift Cone
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[10px]">
          <span className="inline-flex items-center gap-1 text-tq-pos">
            <span className="h-2 w-2 rounded-[1px] bg-[var(--tq-pos)]" />
            Expected Slippage
          </span>
          <span className="inline-flex items-center gap-1 text-tq-info">
            <span className="h-2.5 w-3 rounded-[1px] border border-tq-border" style={{ backgroundColor: 'var(--tq-cone-fill)' }} />
            90% Almgren Drift Cone
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-full overflow-hidden">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = t * maxCost;
          const y = yAt(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--tq-chart-grid)" strokeWidth="1" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="var(--tq-muted)" className="tnum text-[10px]">
                {fmtUsd(val, true)}
              </text>
            </g>
          );
        })}

        <polygon points={conePolygon} fill="var(--tq-cone-fill)" stroke="var(--tq-cone-stroke)" strokeWidth="1" />
        <line
          x1={padL}
          x2={width - padR}
          y1={yBaseline}
          y2={yBaseline}
          stroke="var(--tq-warn)"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <path d={expectedPath} fill="none" stroke="var(--tq-pos)" strokeWidth="2.4" />

        {validRows.map((r, idx) => {
          const cx = padL + ((idx + 0.5) / validRows.length) * plotW;
          const yExp = yAt(r.totalSlippageCostUsd);
          const nearBaseline = Math.abs(yExp - yBaseline) < 22 && r.clips > 1;
          const labelY = nearBaseline ? Math.min(padT + plotH - 12, yExp + 20) : Math.max(padT + 10, yExp - 18);
          const costStr = fmtUsd(r.totalSlippageCostUsd, true);
          const pillW = Math.max(46, costStr.length * 7.2 + 12);

          return (
            <g key={`pt-${r.clips}`}>
              <line
                x1={cx}
                x2={cx}
                y1={yAt(r.worstCase90CostUsd)}
                y2={yAt(r.bestCase90CostUsd)}
                stroke="var(--tq-cone-stroke)"
                strokeDasharray="2 2"
                strokeWidth="1.2"
              />
              <rect
                x={cx - 4.5}
                y={yExp - 4.5}
                width="9"
                height="9"
                rx="1.5"
                fill={r.clips === 1 ? 'var(--tq-warn)' : 'var(--tq-pos)'}
                stroke="var(--tq-surface-alt)"
                strokeWidth="1.5"
              />
              <rect
                x={cx - pillW / 2}
                y={labelY - 10}
                width={pillW}
                height={16}
                rx="3"
                fill="var(--tq-surface)"
                fillOpacity="0.96"
                stroke={r.clips === 1 ? 'var(--tq-warn)' : 'var(--tq-border)'}
                strokeWidth="1"
              />
              <text x={cx} y={labelY + 1.5} textAnchor="middle" fill="var(--tq-ink)" className="tnum text-[10.5px] font-semibold">
                {costStr}
              </text>
              <text x={cx} y={height - 12} textAnchor="middle" fill="var(--tq-muted)" className="tnum text-[11px]">
                {r.clips}× ({r.scheduleDurationHours === 0 ? 'Now' : `${r.scheduleDurationHours}h`})
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
