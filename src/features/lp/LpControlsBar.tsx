'use client';

import React, { useState } from 'react';
import { Calculator, Download } from 'lucide-react';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { parseBoundedNumber } from '@/domain/shared/validation-ui';

export function LpControlsBar({
  mint,
  setMint,
  capitalUsd,
  setCapitalUsd,
  horizonDays,
  setHorizonDays,
  lowerPct,
  setLowerPct,
  upperPct,
  setUpperPct,
  loading,
  onRefresh,
  onExportBundle,
  permalinkState,
  isActive,
}: {
  mint: string;
  setMint: (m: string) => void;
  capitalUsd: number;
  setCapitalUsd: (n: number) => void;
  horizonDays: number;
  setHorizonDays: (n: number) => void;
  lowerPct: number;
  setLowerPct: (n: number) => void;
  upperPct: number;
  setUpperPct: (n: number) => void;
  loading: boolean;
  onRefresh: () => void;
  onExportBundle?: () => void;
  permalinkState?: TailQuantPermalinkState;
  isActive?: boolean;
}) {
  const [customMint, setCustomMint] = useState('');
  const [capitalInput, setCapitalInput] = useState(String(capitalUsd));
  const [mintWarning, setMintWarning] = useState<string | null>(null);
  const [capitalWarning, setCapitalWarning] = useState<string | null>(null);

  const handleCapitalChange = (raw: string) => {
    setCapitalInput(raw);
    const v = parseBoundedNumber(raw, 100, 100_000_000, 'LP Deposit', '$');
    setCapitalWarning(v.warning);
    setCapitalUsd(v.valid ? v.clampedValue : v.clampedValue);
  };

  return (
    <div className="rounded-md border border-tq-border bg-tq-surface p-3">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-tq-muted">Token Presets:</span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => {
                setMintWarning(null);
                setCustomMint(t.mint);
                setMint(t.mint);
              }}
              className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-medium lg:min-h-0 lg:py-0.5 ${
                mint === t.mint
                  ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isValidBase58(customMint)) {
              setMintWarning('Invalid Solana Base58 mint address (must be 32–44 valid chars).');
              return;
            }
            setMintWarning(null);
            setMint(customMint.trim());
          }}
          className="flex w-full gap-1.5 sm:w-auto"
        >
          <input
            data-tq-focus-desk="lp"
            type="text"
            value={customMint}
            onChange={(e) => setCustomMint(e.target.value)}
            placeholder="Paste SPL mint address..."
            className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:w-56 lg:min-h-0"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded border border-tq-border bg-tq-elevated px-3 py-1 text-xs font-semibold text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0"
          >
            Load Mint
          </button>
        </form>
      </div>

      {(mintWarning || capitalWarning) && (
        <div
          role="alert"
          className="mb-2.5 rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-2 text-[11px] font-medium text-tq-neg"
        >
          {[mintWarning, capitalWarning].filter(Boolean).join(' · ')}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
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
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2.5 py-1 tnum text-xs text-tq-ink lg:min-h-0 lg:py-1.5 ${
              capitalWarning ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-tq-muted">Horizon (Days)</label>
          <select
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value))}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tnum text-xs text-tq-ink lg:min-h-0 lg:py-1.5"
          >
            <option value={7}>7 Days</option>
            <option value={30}>30 Days</option>
            <option value={90}>90 Days</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-tq-muted tnum">
            CLMM Lower ({lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`})
          </label>
          <input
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
          <label className="mb-1 block text-[11px] font-medium text-tq-muted tnum">
            CLMM Upper ({upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`})
          </label>
          <input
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

        <div className="col-span-2 flex flex-wrap items-end justify-between gap-2 md:col-span-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded bg-tq-accent px-3 py-1.5 text-xs font-semibold text-black hover:opacity-90 disabled:opacity-50 lg:min-h-0"
          >
            <Calculator className="h-3.5 w-3.5" />
            {loading ? 'Refreshing...' : 'Refresh Live Data'}
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-medium text-tq-muted">Range Presets:</span>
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
            className={`min-h-[44px] rounded border px-2 py-0.5 tnum text-[11px] lg:min-h-0 ${
              lowerPct === rp.l && upperPct === rp.u
                ? 'border-tq-accent bg-tq-accent-soft font-medium text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            {rp.label}
          </button>
        ))}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {onExportBundle && (
            <button
              type="button"
              onClick={onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-tq-accent" />
              Export Bundle
            </button>
          )}
          {permalinkState && <PermalinkButton state={permalinkState} syncUrl={Boolean(isActive)} />}
        </div>
      </div>
    </div>
  );
}
