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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Audit Asset:
          </span>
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
              className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-medium lg:min-h-0 ${
                selectedMint === t.mint
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              data-tq-focus-desk="execution"
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Custom SPL mint..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 placeholder:text-slate-500 sm:w-36 lg:min-h-0"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-md border border-tq-border bg-tq-elevated px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/50 lg:min-h-0"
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
              type="number"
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
              className={`min-h-[44px] w-24 rounded-md border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 sm:w-28 lg:min-h-0 ${
                orderWarning ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
              }`}
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-md border border-tq-border bg-tq-elevated px-2.5 py-1.5 text-xs text-emerald-300 hover:border-emerald-500/50 lg:min-h-0"
            >
              Stress Size
            </button>
          </form>

          <button
            type="button"
            onClick={onToggleDirection}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-tq-border bg-tq-elevated px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 lg:min-h-0"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            {direction === 'buy' ? 'Buy with USDC' : 'Sell into USDC'}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 lg:min-h-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Audit
          </button>
          {onExportBundle && (
            <button
              type="button"
              onClick={onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs text-slate-200 hover:border-emerald-500/50 lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Export Bundle
            </button>
          )}
          {permalinkState && <PermalinkButton state={permalinkState} syncUrl={Boolean(isActive)} />}
        </div>
      </div>

      {(inputWarning || orderWarning) && (
        <div
          role="alert"
          className="rounded border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300"
        >
          {[inputWarning, orderWarning].filter(Boolean).join(' · ')}
        </div>
      )}
    </>
  );
}
