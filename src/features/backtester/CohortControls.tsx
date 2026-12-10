'use client';

import React from 'react';
import { Download, Plus, Search } from 'lucide-react';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import { fmtUsd } from '@/domain/shared/format';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export function CohortControls({
  mode,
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
            onClick={() => setMode('basket')}
            className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-semibold lg:min-h-0 ${
              mode === 'basket'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            Unbiased Cohort (Live + Dead)
          </button>
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-semibold lg:min-h-0 ${
              mode === 'single'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            Single Pool Audit
          </button>
        </div>

        {mode === 'single' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearch();
            }}
            className="flex min-w-[220px] flex-1 items-center gap-1.5"
          >
            <input
              data-tq-focus-desk="backtester"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pool ticker (BONK, WIF, NVDAx) or paste 44-char pool address..."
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
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Inject custom Solana pool into Unbiased Cohort (e.g. WIF/SOL pool)..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-accent bg-tq-accent-soft px-2.5 py-1 text-xs font-semibold text-tq-accent hover:opacity-90 lg:min-h-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Inject Pool
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
          >
            <Download className="h-3 w-3 text-tq-info" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
          >
            <Download className="h-3 w-3 text-tq-accent" />
            Export JSON
          </button>
          {onExportBundle && (
            <button
              type="button"
              onClick={onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              <Download className="h-3 w-3 text-tq-accent" />
              Export Bundle
            </button>
          )}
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
