import React from 'react';
import { QuantTooltip } from './QuantTooltip';

const TONE_MAP = {
  slate: 'text-tq-ink-strong',
  neutral: 'text-tq-ink-strong',
  emerald: 'text-tq-pos',
  rose: 'text-tq-neg',
  amber: 'text-tq-warn',
  cyan: 'text-tq-info',
  accent: 'text-tq-accent',
} as const;

export type MetricCardTone = keyof typeof TONE_MAP;

export function MetricCard({
  label,
  value,
  sub,
  subValue,
  tone = 'slate',
  accent,
  tooltip,
  compact = false,
}: {
  label: string;
  value: string;
  sub?: string;
  subValue?: string;
  tone?: MetricCardTone;
  accent?: MetricCardTone;
  tooltip?: { label?: string; summary: string; formula?: string; uppercaseLabel?: boolean };
  compact?: boolean;
}) {
  const activeTone = accent ?? tone;
  const subText = sub ?? subValue;

  return (
    <div
      className={`rounded-md border border-tq-border bg-tq-surface ${
        compact ? 'px-3 py-2' : 'p-3'
      }`}
    >
      <div className="flex items-center gap-1 text-[11px] font-medium text-tq-muted">
        <span className="truncate">{label}</span>
        {tooltip && (
          <QuantTooltip
            label={label}
            summary={tooltip.summary}
            formula={tooltip.formula}
            uppercaseLabel={false}
          />
        )}
      </div>
      <div className={`mt-1 font-display tnum text-lg font-semibold leading-tight ${TONE_MAP[activeTone]}`}>
        {value}
      </div>
      {subText && (
        <div className="mt-1 tnum text-[11px] leading-snug text-tq-muted">{subText}</div>
      )}
    </div>
  );
}
