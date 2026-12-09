'use client';

import React, { useState } from 'react';
import type { ExitLadderRow } from '@/lib/execution';
import { fmtNum, fmtPct, fmtPrice, fmtUsd } from '@/lib/format';
import type { BacktestTrade, EquityPoint, IlCurvePoint, SlippageTierPoint } from '@/lib/types';

export interface EquitySeriesPoint {
  label: string;
  grossEquity: number;
  netEquity: number;
  survivorEquity?: number;
  drawdownPct: number;
}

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

  // Map trade entry/exit timestamps to nearest curve index
  const tsIndex = new Map<number, number>();
  equityCurve.forEach((pt, idx) => tsIndex.set(pt.timestamp, idx));

  const activeIdx = hoverIdx !== null && equityCurve[hoverIdx] ? hoverIdx : equityCurve.length - 1;
  const active = equityCurve[activeIdx];

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-slate-200">{poolName} Spot Price</span>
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
        <div className="font-mono-num text-[11px] text-slate-300">
          {active.iso.slice(0, 16).replace('T', ' ')} | Close:{' '}
          <span className="text-cyan-300">{fmtPrice(active.price)}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full select-none overflow-visible"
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
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono-num text-[10px]"
              >
                {fmtPrice(val)}
              </text>
            </g>
          );
        })}

        <path d={pricePath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />

        {trades.map((tr) => {
          const ei = tsIndex.get(tr.entryTimestamp);
          const xi = tsIndex.get(tr.exitTimestamp);
          return (
            <g key={tr.id}>
              {ei !== undefined && (
                <polygon
                  points={`${xAt(ei)},${yAt(tr.entryPrice) - 6} ${xAt(ei) - 4.5},${yAt(tr.entryPrice) + 3} ${xAt(ei) + 4.5},${yAt(tr.entryPrice) + 3}`}
                  fill="#10b981"
                />
              )}
              {xi !== undefined && (
                <polygon
                  points={`${xAt(xi)},${yAt(tr.exitPrice) + 6} ${xAt(xi) - 4.5},${yAt(tr.exitPrice) - 3} ${xAt(xi) + 4.5},${yAt(tr.exitPrice) - 3}`}
                  fill={tr.exitReason === 'stop_loss' ? '#f43f5e' : '#22d3ee'}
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
          stroke="#475569"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <circle cx={xAt(activeIdx)} cy={yAt(active.price)} r="3.5" fill="#38bdf8" />
      </svg>
    </div>
  );
}

export function EquityDrawdownChart({
  data,
  mode,
}: {
  data: EquitySeriesPoint[];
  mode: 'single' | 'basket';
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length < 2) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg border border-slate-800 bg-[#0d1320] text-xs text-slate-500">
        Insufficient OHLCV points to render equity curve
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
    <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="h-2 w-4 rounded-sm bg-emerald-400" />
            {mode === 'basket' ? 'Unbiased Net Equity (All Pools)' : 'Net Equity (After Fee & Slippage)'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
            Gross Equity (Zero Cost)
          </span>
          {survivorPath && (
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-amber-400" />
              Survivor-Only Illusion
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="h-2 w-3 rounded-sm bg-rose-500/50" />
            Underwater Drawdown
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-300">
          {active.label.slice(0, 16).replace('T', ' ')} | Net:{' '}
          <span className="text-emerald-400">{fmtUsd(active.netEquity)}</span> | Gross:{' '}
          <span className="text-slate-300">{fmtUsd(active.grossEquity)}</span> | DD:{' '}
          <span className="text-rose-400">-{active.drawdownPct.toFixed(2)}%</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${totalHeight}`}
        className="w-full select-none overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const idx = Math.round(((relX - padL) / plotW) * (data.length - 1));
          setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
        }}
      >
        {/* Horizontal Gridlines (Equity) */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minEq + t * eqRange;
          const y = yEq(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono-num text-[10px]"
              >
                {fmtUsd(val, true)}
              </text>
            </g>
          );
        })}

        {/* Drawdown Panel Baseline */}
        <line
          x1={padL}
          x2={width - padR}
          y1={ddTop}
          y2={ddTop}
          stroke="#334155"
          strokeWidth="1"
        />
        <text x={padL - 8} y={ddTop + 4} textAnchor="end" className="fill-slate-500 font-mono-num text-[10px]">
          0%
        </text>
        <text
          x={padL - 8}
          y={ddTop + ddPlotH}
          textAnchor="end"
          className="fill-rose-400 font-mono-num text-[10px]"
        >
          -{maxDd.toFixed(1)}%
        </text>

        <path d={ddArea} fill="rgba(244, 63, 94, 0.24)" stroke="#f43f5e" strokeWidth="1.2" />

        {/* Curves */}
        <path
          d={grossPath}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        {survivorPath && (
          <path
            d={survivorPath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.8"
            strokeDasharray="6 3"
          />
        )}
        <path d={netPath} fill="none" stroke="#10b981" strokeWidth="2.2" />

        {/* Hover crosshair */}
        <line
          x1={xAt(activeIdx)}
          x2={xAt(activeIdx)}
          y1={padT}
          y2={ddTop + ddHeight - 8}
          stroke="#475569"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <circle
          cx={xAt(activeIdx)}
          cy={yEq(active.netEquity)}
          r="4"
          fill="#10b981"
          stroke="#090d16"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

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
  const height = 240;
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

  const activeIdx = hoverIdx !== null && curve[hoverIdx] ? hoverIdx : curve.findIndex((c) => c.priceRatio >= 2) || Math.floor(curve.length / 2);
  const active = curve[Math.max(0, activeIdx)];

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-cyan-400">
            <span className="h-0.5 w-4 bg-cyan-400" />
            CPMM Full-Range IL
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="h-0.5 w-4 bg-rose-400" />
            CLMM Range IL [{lowerRatio.toFixed(2)}x – {upperRatio.toFixed(2)}x]
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-300">
          Move <span className="text-white">{active.priceRatio.toFixed(2)}x</span> | CPMM:{' '}
          <span className="text-cyan-400">{fmtPct(active.cpmmIlPct)}</span> | CLMM:{' '}
          <span className="text-rose-400">{fmtPct(active.clmmIlPct)}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full select-none overflow-visible"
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
            <line
              x1={padL}
              x2={width - padR}
              y1={yAtIl(tick)}
              y2={yAtIl(tick)}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={yAtIl(tick) + 3}
              textAnchor="end"
              className="fill-slate-500 font-mono-num text-[10px]"
            >
              {tick}%
            </text>
          </g>
        ))}

        {/* Range Shaded Box */}
        <rect
          x={xAtR(Math.max(minR, lowerRatio))}
          width={Math.max(
            4,
            xAtR(Math.min(maxR, upperRatio)) - xAtR(Math.max(minR, lowerRatio))
          )}
          y={padT}
          height={plotH}
          fill="rgba(16, 185, 129, 0.07)"
        />

        {/* Spot 1.0x marker */}
        <line
          x1={xAtR(1.0)}
          x2={xAtR(1.0)}
          y1={padT}
          y2={padT + plotH}
          stroke="#475569"
          strokeDasharray="3 3"
        />

        {[0.5, 1.0, 1.5, 2.0, 3.0, 4.0].map((r) => (
          <text
            key={r}
            x={xAtR(r)}
            y={height - 8}
            textAnchor="middle"
            className="fill-slate-500 font-mono-num text-[10px]"
          >
            {r.toFixed(1)}x
          </text>
        ))}

        <path d={cpmmPath} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
        <path d={clmmPath} fill="none" stroke="#f43f5e" strokeWidth="2.2" />

        <circle cx={xAtR(active.priceRatio)} cy={yAtIl(active.cpmmIlPct)} r="4" fill="#22d3ee" />
        <circle cx={xAtR(active.priceRatio)} cy={yAtIl(active.clmmIlPct)} r="4" fill="#f43f5e" />
      </svg>
    </div>
  );
}

export function SlippageCurveChart({ tiers }: { tiers: SlippageTierPoint[] }) {
  const valid = tiers.filter((t) => !t.error);
  if (valid.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-slate-800 bg-[#0b101b] text-xs text-slate-500">
        Waiting for live Jupiter quotes...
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
    <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-300">
          Jupiter Size-Induced Market Impact vs $100 Baseline (bps)
        </span>
        <span className="font-mono-num text-[11px] text-amber-400">
          Dashed line = 25 bps TWAP split threshold
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = t * maxBps;
          const y = yAt(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-500 font-mono-num text-[10px]">
                {fmtNum(val, 0)}
              </text>
            </g>
          );
        })}

        {/* 25 bps threshold */}
        <line
          x1={padL}
          x2={width - padR}
          y1={yAt(25)}
          y2={yAt(25)}
          stroke="#f59e0b"
          strokeWidth="1.3"
          strokeDasharray="5 4"
        />

        {valid.map((t, idx) => {
          const cx = padL + ((idx + 0.5) / valid.length) * plotW;
          const posBps = Math.max(0, t.slippageBps);
          const y = yAt(posBps);
          const h = Math.max(3, padT + plotH - y);
          const color = posBps > 50 ? '#f43f5e' : posBps > 25 ? '#f59e0b' : '#10b981';

          return (
            <g key={t.orderUsd}>
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx="3"
                fill={color}
                fillOpacity="0.85"
              />
              <text
                x={cx}
                y={y - 6}
                textAnchor="middle"
                className="fill-slate-200 font-mono-num text-[10px]"
              >
                {t.slippageBps.toFixed(1)} bps
              </text>
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-400 font-mono-num text-[11px]"
              >
                {fmtUsd(t.orderUsd, true)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ExecutionFrontierChart({
  rows,
  hourlyVolPct,
}: {
  rows: ExitLadderRow[];
  hourlyVolPct: number;
}) {
  if (!rows || rows.length === 0) return null;

  const width = 660;
  const height = 236;
  const padL = 62;
  const padR = 24;
  const padT = 28;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = rows.flatMap((r) => [
    r.totalSlippageCostUsd,
    r.bestCase90CostUsd,
    r.worstCase90CostUsd,
    0,
  ]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(30, ...allVals);
  const span = Math.max(20, rawMax - rawMin);
  const pad = span * 0.22;
  const minY = rawMin - pad * 0.65;
  const maxY = rawMax + pad * 0.85;
  const yRange = Math.max(1, maxY - minY);

  const yAt = (usd: number) =>
    Math.max(padT, Math.min(padT + plotH, padT + (1 - (usd - minY) / yRange) * plotH));
  const baseline1Clip = rows[0]?.totalSlippageCostUsd ?? 0;
  const yBaseline = yAt(baseline1Clip);

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-200">
          Almgren-Chriss Execution Frontier: Expected Impact vs 90% Price-Drift Cone
        </span>
        <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-amber-400">
            <span className="h-0.5 w-3 border-t-2 border-dashed border-amber-400" />
            1-Clip: {fmtUsd(baseline1Clip)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-cyan-300">
            <span className="h-2.5 w-2.5 rounded-sm border border-cyan-400/50 bg-cyan-400/20" />
            90% Drift (1h σ {hourlyVolPct.toFixed(2)}%)
          </span>
        </div>
      </div>

      {/* Crisp Mobile Summary Strip (< sm) stacked cleanly with zero dangling +/- */}
      <div className="mb-2 grid grid-cols-2 gap-1.5 sm:hidden">
        {rows.map((r) => (
          <div
            key={r.clips}
            className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-[#111827] px-2.5 py-1.5 font-mono-num text-[11px]"
          >
            <div className="text-slate-300">
              <div>{r.clips}×</div>
              <div className="text-[10px] text-slate-500">
                {r.scheduleDurationHours === 0 ? 'Now' : `${r.scheduleDurationHours}h`}
              </div>
            </div>
            <div className="text-right">
              <div className="text-emerald-400">{fmtUsd(r.totalSlippageCostUsd, true)}</div>
              <div className="whitespace-nowrap text-[10px] text-cyan-300">
                {r.almgrenDrift90Usd > 0 ? `±${fmtUsd(r.almgrenDrift90Usd, true)}` : '0 drift'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full select-none">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minY + t * yRange;
          const y = yAt(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 font-mono-num text-[11px]"
              >
                {val < 0 ? `-${fmtUsd(Math.abs(val), true)}` : fmtUsd(val, true)}
              </text>
            </g>
          );
        })}

        {/* Zero shortfall dashed line when favorable drift offsets cost */}
        {minY < 0 && maxY > 0 && (
          <line
            x1={padL}
            x2={width - padR}
            y1={yAt(0)}
            y2={yAt(0)}
            stroke="#475569"
            strokeDasharray="3 3"
          />
        )}

        {/* 1-Clip immediate baseline reference (drawn BEFORE data dots/pills) */}
        <line
          x1={padL}
          x2={width - padR}
          y1={yBaseline}
          y2={yBaseline}
          stroke="#f59e0b"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />

        {/* Layer 1: Drift cone intervals */}
        {rows.map((r, idx) => {
          const cx = padL + ((idx + 0.5) / rows.length) * plotW;
          const yTop = yAt(r.worstCase90CostUsd);
          const yBot = yAt(r.bestCase90CostUsd);
          const coneW = Math.min(48, (plotW / rows.length) * 0.36);
          if (r.almgrenDrift90Usd <= 0) return null;
          return (
            <g key={`cone-${r.clips}`}>
              <rect
                x={cx - coneW / 2}
                y={Math.min(yTop, yBot)}
                width={coneW}
                height={Math.max(4, Math.abs(yBot - yTop))}
                rx="4"
                fill="rgba(34, 211, 238, 0.14)"
                stroke="#06b6d4"
                strokeOpacity="0.48"
                strokeWidth="1"
              />
              <line
                x1={cx - coneW * 0.35}
                x2={cx + coneW * 0.35}
                y1={yTop}
                y2={yTop}
                stroke="#22d3ee"
                strokeWidth="1.5"
              />
              <line
                x1={cx - coneW * 0.35}
                x2={cx + coneW * 0.35}
                y1={yBot}
                y2={yBot}
                stroke="#22d3ee"
                strokeOpacity="0.65"
                strokeWidth="1.2"
              />
            </g>
          );
        })}

        {/* Layer 2: Dots & Opaque Dark Pill Badges (Zero line strike-through guaranteed) */}
        {rows.map((r, idx) => {
          const cx = padL + ((idx + 0.5) / rows.length) * plotW;
          const yExp = yAt(r.totalSlippageCostUsd);
          const nearBaseline = Math.abs(yExp - yBaseline) < 22 && r.clips > 1;
          const labelY = nearBaseline ? Math.min(padT + plotH - 12, yExp + 20) : Math.max(padT + 10, yExp - 18);
          const costStr = fmtUsd(r.totalSlippageCostUsd, true);
          const pillW = Math.max(46, costStr.length * 7.2 + 12);

          return (
            <g key={`pt-${r.clips}`}>
              <circle
                cx={cx}
                cy={yExp}
                r="5.5"
                fill={r.clips === 1 ? '#f59e0b' : '#10b981'}
                stroke="#090d16"
                strokeWidth="2"
              />
              <rect
                x={cx - pillW / 2}
                y={labelY - 10}
                width={pillW}
                height={16}
                rx="4"
                fill="#090d16"
                fillOpacity="0.96"
                stroke={r.clips === 1 ? '#f59e0b' : '#334155'}
                strokeOpacity="0.7"
                strokeWidth="1"
              />
              <text
                x={cx}
                y={labelY + 1.5}
                textAnchor="middle"
                className="fill-slate-100 font-mono-num text-[10.5px] font-semibold"
              >
                {costStr}
              </text>
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-300 font-mono-num text-[11px]"
              >
                {r.clips}× ({r.scheduleDurationHours === 0 ? 'Now' : `${r.scheduleDurationHours}h`})
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
