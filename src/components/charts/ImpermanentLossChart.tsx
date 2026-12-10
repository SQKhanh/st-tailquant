'use client';

import React, { useState } from 'react';
import type { IlCurvePoint } from '@/domain/lp/types';
import { fmtPct } from '@/domain/shared/format';

export function ImpermanentLossChart({
  curve,
  lowerRatio,
  upperRatio,
}: {
  curve: IlCurvePoint[];
  lowerRatio: number;
  upperRatio: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!curve || curve.length < 3) return null;

  const width = 760;
  const height = 232;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minR = curve[0].priceRatio;
  const maxR = curve[curve.length - 1].priceRatio;
  const minIl = Math.min(-25, ...curve.map((c) => Math.min(c.cpmmIlPct, c.clmmIlPct))) * 1.05;
  const maxIl = 2;

  const xAtR = (r: number) => padL + ((r - minR) / Math.max(0.1, maxR - minR)) * plotW;
  const yAtIl = (il: number) => padT + ((maxIl - il) / (maxIl - minIl)) * plotH;

  const cpmmPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAtR(p.priceRatio).toFixed(1)},${yAtIl(p.cpmmIlPct).toFixed(1)}`)
    .join(' ');
  const clmmPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAtR(p.priceRatio).toFixed(1)},${yAtIl(p.clmmIlPct).toFixed(1)}`)
    .join(' ');

  const defaultIdx = curve.findIndex((c) => c.priceRatio >= 2);
  const activeIdx =
    hoverIdx !== null && curve[hoverIdx]
      ? hoverIdx
      : defaultIdx >= 0
        ? defaultIdx
        : Math.floor(curve.length / 2);
  const active = curve[Math.max(0, activeIdx)];

  return (
    <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-tq-info">
            <span className="h-0.5 w-4" style={{ backgroundColor: 'var(--tq-info)' }} />
            CPMM Full-Range IL
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-tq-neg">
            <span className="h-0.5 w-4" style={{ backgroundColor: 'var(--tq-neg)' }} />
            CLMM Range IL [{lowerRatio.toFixed(2)}x – {upperRatio.toFixed(2)}x]
          </span>
        </div>
        <div className="tnum text-tq-muted">
          Move <span className="font-semibold text-tq-ink">{active.priceRatio.toFixed(2)}x</span> | CPMM:{' '}
          <span className="font-semibold text-tq-info">{fmtPct(active.cpmmIlPct)}</span> | CLMM:{' '}
          <span className="font-semibold text-tq-neg">{fmtPct(active.clmmIlPct)}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-full select-none overflow-hidden"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const targetR = minR + ((relX - padL) / plotW) * (maxR - minR);
          let best = 0;
          let bestDist = Infinity;
          curve.forEach((p, idx) => {
            const d = Math.abs(p.priceRatio - targetR);
            if (d < bestDist) {
              bestDist = d;
              best = idx;
            }
          });
          setHoverIdx(best);
        }}
      >
        {[0, -10, -20, -35, -50].filter((v) => v >= minIl).map((tick) => (
          <g key={tick}>
            <line x1={padL} x2={width - padR} y1={yAtIl(tick)} y2={yAtIl(tick)} stroke="var(--tq-chart-grid)" strokeWidth="1" />
            <text x={padL - 8} y={yAtIl(tick) + 3} textAnchor="end" fill="var(--tq-muted)" className="tnum text-[10px]">
              {tick}%
            </text>
          </g>
        ))}

        <rect
          x={xAtR(Math.max(minR, lowerRatio))}
          width={Math.max(4, xAtR(Math.min(maxR, upperRatio)) - xAtR(Math.max(minR, lowerRatio)))}
          y={padT}
          height={plotH}
          fill="var(--tq-range-fill)"
        />
        <line x1={xAtR(1.0)} x2={xAtR(1.0)} y1={padT} y2={padT + plotH} stroke="var(--tq-chart-axis)" strokeDasharray="3 3" />

        {[0.5, 1.0, 1.5, 2.0, 3.0, 4.0].map((r) => (
          <text key={r} x={xAtR(r)} y={height - 8} textAnchor="middle" fill="var(--tq-muted)" className="tnum text-[10px]">
            {r.toFixed(1)}x
          </text>
        ))}

        <path d={cpmmPath} fill="none" stroke="var(--tq-info)" strokeWidth="2.2" />
        <path d={clmmPath} fill="none" stroke="var(--tq-neg)" strokeWidth="2.2" />
        <rect
          x={xAtR(active.priceRatio) - 3.5}
          y={yAtIl(active.cpmmIlPct) - 3.5}
          width="7"
          height="7"
          fill="var(--tq-info)"
        />
        <rect
          x={xAtR(active.priceRatio) - 3.5}
          y={yAtIl(active.clmmIlPct) - 3.5}
          width="7"
          height="7"
          fill="var(--tq-neg)"
        />
      </svg>
    </div>
  );
}
