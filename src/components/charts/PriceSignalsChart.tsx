'use client';

import React, { useState } from 'react';
import type { BacktestTrade, EquityPoint } from '@/domain/backtest/types';
import { fmtPrice } from '@/domain/shared/format';

export function PriceSignalsChart({
  equityCurve,
  trades,
  poolName,
}: {
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
  poolName: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!equityCurve || equityCurve.length < 2) return null;

  const width = 820;
  const height = 165;
  const padL = 62;
  const padR = 18;
  const padT = 16;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const prices = equityCurve.map((p) => p.price);
  const minP = Math.min(...prices) * 0.992;
  const maxP = Math.max(...prices) * 1.008;
  const pRange = Math.max(1e-12, maxP - minP);

  const xAt = (i: number) => padL + (i / Math.max(1, equityCurve.length - 1)) * plotW;
  const yAt = (p: number) => padT + (1 - (p - minP) / pRange) * plotH;

  const pricePath = equityCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(pt.price).toFixed(1)}`)
    .join(' ');

  const tsIndex = new Map<number, number>();
  equityCurve.forEach((pt, idx) => tsIndex.set(pt.timestamp, idx));

  const activeIdx = hoverIdx !== null && equityCurve[hoverIdx] ? hoverIdx : equityCurve.length - 1;
  const active = equityCurve[activeIdx];

  return (
    <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-tq-ink">
            {poolName.includes('/') ? poolName.split('/')[0].trim() : poolName} Spot Price (USD)
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <span className="text-[10px]">▲</span> Entry Fill
          </span>
          <span className="inline-flex items-center gap-1 text-cyan-400">
            <span className="text-[10px]">▼</span> Signal Exit
          </span>
          <span className="inline-flex items-center gap-1 text-rose-400">
            <span className="text-[10px]">▼</span> Stop-Loss
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-tq-muted">
          {active.iso.slice(0, 16).replace('T', ' ')} | Close:{' '}
          <span className="text-cyan-300">{fmtPrice(active.price)}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-full select-none overflow-hidden"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const idx = Math.round(((relX - padL) / plotW) * (equityCurve.length - 1));
          setHoverIdx(Math.max(0, Math.min(equityCurve.length - 1, idx)));
        }}
      >
        {[0, 0.33, 0.66, 1].map((t) => {
          const val = minP + t * pRange;
          const y = yAt(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--tq-chart-grid)" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="var(--tq-muted)"
                className="font-mono-num text-[10px]"
              >
                {fmtPrice(val)}
              </text>
            </g>
          );
        })}

        <path d={pricePath} fill="none" stroke="var(--tq-info)" strokeWidth="1.8" />

        {trades.map((tr) => {
          const ei = tsIndex.get(tr.entryTimestamp);
          const xi = tsIndex.get(tr.exitTimestamp);
          return (
            <g key={tr.id}>
              {ei !== undefined && (
                <polygon
                  points={`${xAt(ei)},${yAt(tr.entryPrice) - 6} ${xAt(ei) - 4.5},${yAt(tr.entryPrice) + 3} ${xAt(ei) + 4.5},${yAt(tr.entryPrice) + 3}`}
                  fill="var(--tq-pos)"
                />
              )}
              {xi !== undefined && (
                <polygon
                  points={`${xAt(xi)},${yAt(tr.exitPrice) + 6} ${xAt(xi) - 4.5},${yAt(tr.exitPrice) - 3} ${xAt(xi) + 4.5},${yAt(tr.exitPrice) - 3}`}
                  fill={tr.exitReason === 'stop_loss' ? 'var(--tq-neg)' : 'var(--tq-info)'}
                />
              )}
            </g>
          );
        })}

        <line
          x1={xAt(activeIdx)}
          x2={xAt(activeIdx)}
          y1={padT}
          y2={padT + plotH}
          stroke="var(--tq-chart-axis)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <circle cx={xAt(activeIdx)} cy={yAt(active.price)} r="3.5" fill="var(--tq-info)" />
      </svg>
    </div>
  );
}
