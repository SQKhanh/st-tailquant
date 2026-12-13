'use client';

import React from 'react';
import { Download, Plus, Search } from 'lucide-react';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import { fmtUsd } from '@/domain/shared/format';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export function CohortControls({
  mode,
  canExport,
  setMode,
  customInput,
  setCustomInput,
  customNote,
  searchQuery,
  setSearchQuery,
  searchResults,
  setSearchResults,
  searching,
  onSearch,
  onAddCustomPool,
  setPoolAddress,
  onExportCsv,
  onExportJson,
  onExportBundle,
  permalinkState,
  isActive,
}: {
  canExport: boolean;
  mode: 'single' | 'basket';
  setMode: (m: 'single' | 'basket') => void;
  customInput: string;
  setCustomInput: (s: string) => void;
  customNote: string | null;
  searchQuery: string;
  setSearchQuery: (s: string) => void;
  searchResults: SolanaPoolSummary[];
  setSearchResults: (p: SolanaPoolSummary[]) => void;
  searching: boolean;
  onSearch: () => void;
  onAddCustomPool: () => void;
  setPoolAddress: (addr: string) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportBundle?: () => void;
  permalinkState?: TailQuantPermalinkState;
  isActive?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={mode === 'basket'} onClick={() => setMode('basket')}
            className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-semibold lg:min-h-0 ${
              mode === 'basket'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            All Sampled Pools
          </button>
          <button
            type="button"
            aria-pressed={mode === 'single'} onClick={() => setMode('single')}
            className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-semibold lg:min-h-0 ${
              mode === 'single'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            Single Pool
          </button>
        </div>

        {mode === 'single' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearch();
            }}
            className="flex w-full min-w-0 flex-col gap-1.5 min-[380px]:w-auto min-[380px]:min-w-[220px] min-[380px]:flex-1 min-[380px]:flex-row min-[380px]:items-center"
          >
            <input
              data-tq-focus-desk="backtester"
              type="text"
              aria-label="Ticker or pool address" value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker or pool address..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0"
            >
              <Search className="h-3.5 w-3.5 text-tq-accent" />
              {searching ? '...' : 'Load'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAddCustomPool();
            }}
            className="flex min-w-[220px] flex-1 items-center gap-1.5"
          >
            <input
              data-tq-focus-desk="backtester"
              type="text"
              aria-label="Custom Solana pool address" value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Paste pool address..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-accent bg-tq-accent-soft px-2.5 py-1 text-xs font-semibold text-tq-accent hover:opacity-90 lg:min-h-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Pool
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-1">
          <details className="relative" onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
          }} onKeyDown={e => {
            if (e.key === 'Escape') {
              e.currentTarget.open = false;
              e.currentTarget.querySelector('summary')?.focus();
            }
          }}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded border border-tq-border px-3 text-xs font-medium lg:min-h-7">
              <Download className="h-3.5 w-3.5" /> Export ▾
            </summary>
            <div className="absolute left-0 z-20 mt-1 grid w-40 rounded border border-tq-border bg-tq-elevated p-1 shadow-lg sm:left-auto sm:right-0">
              {([['CSV', onExportCsv], ['JSON', onExportJson], ['Audit bundle', onExportBundle]] as const).map(([name, action]) => action && (
                <button key={name} type="button" disabled={!canExport} className="min-h-11 rounded px-2 text-left text-xs hover:bg-tq-surface-alt disabled:opacity-50"
                  onClick={e => { action(); e.currentTarget.closest('details')!.open = false; }}>
                  {name}
                </button>
              ))}
            </div>
          </details>
          {permalinkState && <PermalinkButton state={permalinkState} syncUrl={Boolean(isActive)} />}
        </div>
      </div>

      {mode === 'single' && searchResults.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {searchResults.slice(0, 6).map((sr) => (
            <button
              key={sr.address}
              type="button"
              onClick={() => {
                setPoolAddress(sr.address);
                setSearchResults([]);
              }}
              className="min-h-[44px] rounded border border-tq-border bg-tq-surface px-2 py-1 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              {sr.name} ({sr.dex}) · {fmtUsd(sr.reserveUsd, true)}
            </button>
          ))}
        </div>
      )}

      {customNote && (
        <div
          role="alert"
          className="rounded border-l-2 border-l-[var(--tq-neg)] bg-tq-surface px-3 py-1.5 text-[11px] text-tq-neg"
        >
          {customNote}
        </div>
      )}
    </div>
  );
}
