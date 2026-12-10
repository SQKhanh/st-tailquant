'use client';

import React, { useState } from 'react';
import { fmtUsd } from '@/domain/shared/format';

export interface EquitySeriesPoint {
  label: string;
  grossEquity: number;
  netEquity: number;
  survivorEquity?: number;
  drawdownPct: number;
}

export function EquityDrawdownChart({
  data,
  mode,
  loading = false,
}: {
  data: EquitySeriesPoint[];
  mode: 'single' | 'basket';
  loading?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length < 2) {
    return (
      <div
        className={`flex h-72 items-center justify-center rounded-lg border border-tq-border bg-tq-surface-alt text-xs text-tq-muted ${
          loading ? 'animate-pulse' : ''
        }`}
      >
        {loading
          ? 'Loading live CoinGecko OHLCV & simulating strategy equity...'
          : 'Insufficient OHLCV points to render equity curve'}
      </div>
    );
  }

  const width = 820;
  const topHeight = 186;
  const ddHeight = 96;
  const totalHeight = topHeight + ddHeight + 42;
  const padL = 62;
  const padR = 18;
  const padT = 16;
  const plotW = width - padL - padR;

  const allEq = data.flatMap((d) =>
    d.survivorEquity !== undefined
      ? [d.grossEquity, d.netEquity, d.survivorEquity]
      : [d.grossEquity, d.netEquity]
  );
  const minEq = Math.min(...allEq) * 0.992;
  const maxEq = Math.max(...allEq) * 1.008;
  const eqRange = Math.max(1, maxEq - minEq);
  const peakObservedDd = Math.max(...data.map((d) => d.drawdownPct));
  const maxDd = Math.max(8, peakObservedDd * 1.22);

  const xAt = (i: number) => padL + (i / Math.max(1, data.length - 1)) * plotW;
  const yEq = (v: number) => padT + (1 - (v - minEq) / eqRange) * (topHeight - padT - 14);
  const ddTop = topHeight + 22;
  const ddPlotH = ddHeight - 16;
  const yDd = (dd: number) => ddTop + (Math.min(maxDd, Math.max(0, dd)) / maxDd) * ddPlotH;

  const buildPath = (fn: (d: EquitySeriesPoint) => number) =>
    data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yEq(fn(d)).toFixed(1)}`)
      .join(' ');

  const netPath = buildPath((d) => d.netEquity);
  const grossPath = buildPath((d) => d.grossEquity);
  const survivorPath =
    mode === 'basket' && data[0].survivorEquity !== undefined
      ? buildPath((d) => d.survivorEquity ?? d.netEquity)
      : null;

  const ddArea = [
    `M${xAt(0).toFixed(1)},${ddTop}`,
    ...data.map((d, i) => `L${xAt(i).toFixed(1)},${yDd(d.drawdownPct).toFixed(1)}`),
    `L${xAt(data.length - 1).toFixed(1)},${ddTop}`,
    'Z',
  ].join(' ');

  const activeIdx = hoverIdx !== null && data[hoverIdx] ? hoverIdx : data.length - 1;
  const active = data[activeIdx];

  return (
    <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="h-2 w-4 rounded-sm" style={{ backgroundColor: 'var(--tq-pos)' }} />
            {mode === 'basket' ? 'Unbiased Net Equity (All Pools)' : 'Net Equity (After Fee & Slippage)'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-tq-muted">
            <span className="h-0.5 w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--tq-muted)' }} />
            Gross Equity (Zero Cost)
          </span>
          {survivorPath && (
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="h-0.5 w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--tq-warn)' }} />
              Survivor-Only Illusion
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="h-2 w-3 rounded-sm bg-rose-500/50" />
            Underwater Drawdown
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-tq-muted">
          {active.label.slice(0, 16).replace('T', ' ')} | Net:{' '}
          <span className="text-emerald-400">{fmtUsd(active.netEquity)}</span> | Gross:{' '}
          <span className="text-tq-ink">{fmtUsd(active.grossEquity)}</span> | DD:{' '}
          <span className="text-rose-400">-{active.drawdownPct.toFixed(2)}%</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${totalHeight}`}
        className="w-full max-w-full select-none overflow-hidden"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const idx = Math.round(((relX - padL) / plotW) * (data.length - 1));
          setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minEq + t * eqRange;
          const y = yEq(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--tq-chart-grid)" strokeWidth="1" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="var(--tq-muted)" className="font-mono-num text-[10px]">
                {fmtUsd(val, true)}
              </text>
            </g>
          );
        })}

        <line x1={padL} x2={width - padR} y1={ddTop} y2={ddTop} stroke="var(--tq-chart-axis)" strokeWidth="1" />
        <text x={padL - 8} y={ddTop + 4} textAnchor="end" fill="var(--tq-muted)" className="font-mono-num text-[10px]">
          0%
        </text>
        <text x={padL - 8} y={ddTop + ddPlotH} textAnchor="end" fill="var(--tq-neg)" className="font-mono-num text-[10px]">
          -{maxDd.toFixed(1)}%
        </text>

        <path d={ddArea} fill="var(--tq-dd-fill)" stroke="var(--tq-neg)" strokeWidth="1.2" />
        <path d={grossPath} fill="none" stroke="var(--tq-muted)" strokeWidth="1.5" strokeDasharray="4 4" />
        {survivorPath && (
          <path d={survivorPath} fill="none" stroke="var(--tq-warn)" strokeWidth="1.8" strokeDasharray="6 3" />
        )}
        <path d={netPath} fill="none" stroke="var(--tq-pos)" strokeWidth="2.2" />

        <line
          x1={xAt(activeIdx)}
          x2={xAt(activeIdx)}
          y1={padT}
          y2={ddTop + ddHeight - 8}
          stroke="var(--tq-chart-axis)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <circle
          cx={xAt(activeIdx)}
          cy={yEq(active.netEquity)}
          r="4"
          fill="var(--tq-pos)"
          stroke="var(--tq-surface-alt)"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}
