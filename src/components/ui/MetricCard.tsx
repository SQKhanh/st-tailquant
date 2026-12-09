'use client';

import React from 'react';
import { QuantTooltip } from './QuantTooltip';

export type MetricTone = 'emerald' | 'rose' | 'amber' | 'cyan' | 'slate';

const TONE_TEXT: Record<MetricTone, string> = {
  emerald: 'text-emerald-400',
  rose: 'text-rose-400',
  amber: 'text-amber-400',
  cyan: 'text-cyan-400',
  slate: 'text-slate-100',
};

export function MetricCard({
  label,
  value,
  sub,
  tone = 'slate',
  tooltip,
  className = '',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: MetricTone;
  tooltip?: { label?: string; summary: string; formula?: string; uppercaseLabel?: boolean };
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-slate-800 bg-[#111827] p-3 ${className}`}>
      <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
        <span className={tooltip?.uppercaseLabel === false ? 'normal-case' : ''}>{label}</span>
        {tooltip && (
          <QuantTooltip
            label={tooltip.label || label}
            summary={tooltip.summary}
            formula={tooltip.formula}
            uppercaseLabel={tooltip.uppercaseLabel}
          />
        )}
      </div>
      <div className={`mt-1 font-mono-num text-lg font-semibold ${TONE_TEXT[tone]}`}>{value}</div>
      {sub && <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}
