'use client';

import React from 'react';
import { ArrowLeftRight, Download, RefreshCw } from 'lucide-react';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { parseBoundedNumber } from '@/domain/shared/validation-ui';

interface ExecutionControlsBarProps {
  selectedMint: string;
  customMint: string;
  setCustomMint: (val: string) => void;
  setSelectedMint: (val: string) => void;
  setSelectedPool: (val: string) => void;
  inputWarning: string | null;
  setInputWarning: (val: string | null) => void;
  customOrderInput: string;
  setCustomOrderInput: (val: string) => void;
  orderWarning: string | null;
  setOrderWarning: (val: string | null) => void;
  setOrderUsd: (val: number) => void;
  direction: 'buy' | 'sell';
  onToggleDirection: () => void;
  loading: boolean;
  onRefresh: () => void;
  onExportBundle?: () => void;
  permalinkState?: TailQuantPermalinkState;
  isActive?: boolean;
}

export function ExecutionControlsBar({
  selectedMint,
  customMint,
  setCustomMint,
  setSelectedMint,
  setSelectedPool,
  inputWarning,
  setInputWarning,
  customOrderInput,
  setCustomOrderInput,
  orderWarning,
  setOrderWarning,
  setOrderUsd,
  direction,
  onToggleDirection,
  loading,
  onRefresh,
  onExportBundle,
  permalinkState,
  isActive,
}: ExecutionControlsBarProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-tq-border bg-tq-surface px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 hidden sm:inline text-[11px] font-medium text-tq-muted">Audit Asset:</span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => {
                setInputWarning(null);
                setSelectedMint(t.mint);
                setCustomMint(t.mint);
                setSelectedPool(t.defaultPool);
              }}
              className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-medium lg:min-h-0 lg:py-0.5 ${
                selectedMint === t.mint
                  ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isValidBase58(customMint)) {
                setInputWarning('Invalid Solana Base58 mint address.');
                return;
              }
              setInputWarning(null);
              setSelectedMint(customMint.trim());
              setSelectedPool('');
            }}
            className="flex items-center gap-1"
          >
            <input
              aria-label="Execution token mint" data-tq-focus-desk="execution"
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Custom SPL mint..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:w-36 lg:min-h-0 lg:py-1.5"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs font-medium text-tq-info hover:border-tq-accent lg:min-h-0 lg:py-1.5"
            >
              Mint
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = parseBoundedNumber(customOrderInput, 100, 5_000_000, 'Stress Size', '$');
              setOrderWarning(v.warning);
              if (v.valid) setOrderUsd(v.clampedValue);
            }}
            className="flex items-center gap-1"
          >
            <input
              aria-label="Order size in dollars" type="number"
              min={100}
              max={5000000}
              aria-invalid={Boolean(orderWarning)}
              value={customOrderInput}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomOrderInput(raw);
                const v = parseBoundedNumber(raw, 100, 5_000_000, 'Stress Size', '$');
                setOrderWarning(v.warning);
              }}
              className={`min-h-[44px] w-24 rounded border bg-tq-surface-alt px-2.5 py-1 tnum text-xs text-tq-ink sm:w-28 lg:min-h-0 lg:py-1.5 ${
                orderWarning ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
              }`}
            />
            <button
              type="submit"
              className="min-h-[44px] rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs font-medium text-tq-pos hover:border-tq-accent lg:min-h-0 lg:py-1.5"
            >
              Stress Size
            </button>
          </form>

          <button
            type="button"
            onClick={onToggleDirection}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-tq-border bg-tq-elevated px-3 py-1 text-xs font-medium text-tq-ink hover:border-tq-accent lg:min-h-0 lg:py-1.5"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-tq-warn" />
            {direction === 'buy' ? 'Buy with USDC' : 'Sell into USDC'}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="tq-btn-primary inline-flex min-h-[44px] items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold lg:min-h-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Audit
          </button>

          {onExportBundle && (
            <button
              type="button"
              onClick={onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-tq-accent" />
              Export Bundle
            </button>
          )}
          {permalinkState && <PermalinkButton state={permalinkState} syncUrl={Boolean(isActive)} />}
        </div>
      </div>

      {(inputWarning || orderWarning) && (
        <div
          role="alert"
          className="rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-2 text-[11px] font-medium text-tq-neg"
        >
          {[inputWarning, orderWarning].filter(Boolean).join(' · ')}
        </div>
      )}
    </>
  );
}
