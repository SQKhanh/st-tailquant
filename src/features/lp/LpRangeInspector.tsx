'use client';

import React, { useState } from 'react';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import { parseBoundedNumber } from '@/domain/shared/validation-ui';

export function LpRangeInspector({
  capitalUsd,
  setCapitalUsd,
  horizonDays,
  setHorizonDays,
  lowerPct,
  setLowerPct,
  upperPct,
  setUpperPct,
}: {
  capitalUsd: number;
  setCapitalUsd: (n: number) => void;
  horizonDays: number;
  setHorizonDays: (n: number) => void;
  lowerPct: number;
  setLowerPct: (n: number) => void;
  upperPct: number;
  setUpperPct: (n: number) => void;
}) {
  const [capitalInput, setCapitalInput] = useState(String(capitalUsd));
  const [capitalWarning, setCapitalWarning] = useState<string | null>(null);

  const handleCapitalChange = (raw: string) => {
    setCapitalInput(raw);
    const v = parseBoundedNumber(raw, 100, 100_000_000, 'LP Deposit', '$');
    setCapitalWarning(v.warning);
    setCapitalUsd(v.clampedValue);
  };

  return (
    <div className="space-y-2.5 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-tq-ink">CLMM Range &amp; Position Parameters</span>
        <span className="tnum text-[10px] text-tq-muted">
          Width {(upperPct - lowerPct).toFixed(0)}%
        </span>
      </div>

      {capitalWarning && (
        <div
          role="alert"
          className="rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-2.5 py-1.5 text-[11px] font-medium text-tq-neg"
        >
          {capitalWarning}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="lp-deposit-input" className="mb-1 block text-[11px] font-medium text-tq-muted">
            LP Deposit ($)
          </label>
          <input
            id="lp-deposit-input"
            type="number"
            value={capitalInput}
            min={100}
            max={100_000_000}
            step={1000}
            aria-invalid={Boolean(capitalWarning)}
            onChange={(e) => handleCapitalChange(e.target.value)}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0 ${
              capitalWarning ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-tq-muted">Horizon (Days)</label>
          <select aria-label="LP horizon in days"
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value))}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0"
          >
            <option value={7}>7 Days</option>
            <option value={30}>30 Days</option>
            <option value={90}>90 Days</option>
          </select>
        </div>
      </div>

      <div className="space-y-2 border-y border-tq-border py-2">
        <div>
          <div className="mb-0.5 flex items-center justify-between text-[11px] tnum">
            <span className="font-medium text-tq-muted">CLMM Lower</span>
            <span className="font-semibold text-tq-warn">
              {lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`}
            </span>
          </div>
          <input
            aria-label={`CLMM Lower (${lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`})`}
            type="range"
            min={-80}
            max={30}
            step={1}
            value={lowerPct}
            onChange={(e) => {
              const next = Number(e.target.value);
              setLowerPct(next);
              if (upperPct <= next) setUpperPct(next + 5);
            }}
            style={{ accentColor: 'var(--tq-warn)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
        </div>

        <div>
          <div className="mb-0.5 flex items-center justify-between text-[11px] tnum">
            <span className="font-medium text-tq-muted">CLMM Upper</span>
            <span className="font-semibold text-tq-pos">
              {upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}
            </span>
          </div>
          <input
            aria-label={`CLMM Upper (${upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`})`}
            type="range"
            min={-20}
            max={120}
            step={1}
            value={upperPct}
            onChange={(e) => {
              const next = Number(e.target.value);
              setUpperPct(next);
              if (lowerPct >= next) setLowerPct(next - 5);
            }}
            style={{ accentColor: 'var(--tq-accent)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
        </div>
      </div>

      <div>
        <div className="mb-1 text-[10px] font-medium text-tq-muted">Range Presets</div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          {[
            { label: '±1% Ultra', l: -1, u: 1 },
            { label: '-20% / +25% Balanced', l: DEFAULT_LP_RANGE.lowerPct, u: DEFAULT_LP_RANGE.upperPct },
            { label: '-60% / +100% Wide', l: -60, u: 100 },
            { label: '+10% / +40% 100% Base', l: 10, u: 40 },
          ].map((rp) => (
            <button
              key={rp.label}
              type="button"
              onClick={() => {
                setLowerPct(rp.l);
                setUpperPct(rp.u);
              }}
              className={`min-h-[44px] rounded border px-2 py-1 text-left tnum text-[11px] lg:min-h-0 ${
                lowerPct === rp.l && upperPct === rp.u
                  ? 'border-tq-accent bg-tq-accent-soft font-semibold text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {rp.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
