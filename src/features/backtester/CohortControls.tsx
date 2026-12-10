'use client';

import React from 'react';
import { Download, Plus, Search } from 'lucide-react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import { fmtUsd } from '@/domain/shared/format';
import { PRESET_POOLS } from '@/domain/shared/presets';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import { SavedPresetsBar } from '@/components/ui/SavedPresetsBar';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import { BacktestParamGrid } from './BacktestParamGrid';

interface CohortControlsProps {
  mode: 'single' | 'basket';
  setMode: (m: 'single' | 'basket') => void;
  poolAddress: string;
  setPoolAddress: (addr: string) => void;
  strategy: BacktestStrategyId;
  setStrategy: (s: BacktestStrategyId) => void;
  timeframe: 'hour' | '4h' | 'day' | 'minute';
  setTimeframe: (t: 'hour' | '4h' | 'day' | 'minute') => void;
  capital: number;
  setCapital: (n: number) => void;
  feeBps: number;
  setFeeBps: (n: number) => void;
  stopLossPct: number;
  setStopLossPct: (n: number) => void;
  stressMultiplier: number;
  setStressMultiplier: (n: number) => void;
  executionTiming: 'close' | 'next_open';
  setExecutionTiming: (v: 'close' | 'next_open') => void;
  customInput: string;
  setCustomInput: (s: string) => void;
  customNote: string | null;
  searchQuery: string;
  setSearchQuery: (s: string) => void;
  searchResults: SolanaPoolSummary[];
  setSearchResults: (p: SolanaPoolSummary[]) => void;
  searching: boolean;
  loading: boolean;
  onSearch: () => void;
  onAddCustomPool: () => void;
  onRun: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportBundle?: () => void;
  permalinkState?: TailQuantPermalinkState;
  isActive?: boolean;
}

export function CohortControls(p: CohortControlsProps) {
  return (
    <div className="space-y-2.5 rounded-md border border-tq-border bg-tq-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => p.setMode('basket')}
            className={`min-h-[44px] rounded border px-3 py-1.5 text-xs font-semibold lg:min-h-0 lg:py-1 ${
              p.mode === 'basket'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            Unbiased Cohort (Live + Dead)
          </button>
          <button
            type="button"
            onClick={() => p.setMode('single')}
            className={`min-h-[44px] rounded border px-3 py-1.5 text-xs font-semibold lg:min-h-0 lg:py-1 ${
              p.mode === 'single'
                ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
            }`}
          >
            Single Pool Audit
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={p.onExportCsv}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
          >
            <Download className="h-3.5 w-3.5 text-tq-info" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={p.onExportJson}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
          >
            <Download className="h-3.5 w-3.5 text-tq-accent" />
            Export JSON
          </button>
          {p.onExportBundle && (
            <button
              type="button"
              onClick={p.onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-tq-accent" />
              Export Bundle
            </button>
          )}
          {p.permalinkState && <PermalinkButton state={p.permalinkState} syncUrl={Boolean(p.isActive)} />}
        </div>
      </div>

      {p.mode === 'single' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-tq-muted">Pools:</span>
            {PRESET_POOLS.map((pool) => (
              <button
                key={pool.address}
                type="button"
                onClick={() => {
                  p.setPoolAddress(pool.address);
                  p.setSearchQuery(pool.address);
                }}
                className={`min-h-[44px] rounded border px-2 py-1 text-xs font-medium lg:min-h-0 lg:py-0.5 ${
                  p.poolAddress === pool.address
                    ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                    : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
                }`}
              >
                {pool.pair}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              p.onSearch();
            }}
            className="flex gap-1.5"
          >
            <input
              data-tq-focus-desk="backtester"
              type="text"
              value={p.searchQuery}
              onChange={(e) => p.setSearchQuery(e.target.value)}
              placeholder="Search pool ticker (BONK, WIF, NVDAx) or paste 44-char pool address..."
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0 lg:py-1.5"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-elevated px-3 py-1 text-xs font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0 lg:py-1.5"
            >
              <Search className="h-3.5 w-3.5 text-tq-accent" />
              {p.searching ? '...' : 'Load'}
            </button>
          </form>

          {p.searchResults.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {p.searchResults.slice(0, 6).map((sr) => (
                <button
                  key={sr.address}
                  type="button"
                  onClick={() => {
                    p.setPoolAddress(sr.address);
                    p.setSearchResults([]);
                  }}
                  className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0"
                >
                  {sr.name} ({sr.dex}) · {fmtUsd(sr.reserveUsd, true)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            p.onAddCustomPool();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            data-tq-focus-desk="backtester"
            type="text"
            value={p.customInput}
            onChange={(e) => p.setCustomInput(e.target.value)}
            placeholder="Inject custom Solana pool into Unbiased Cohort (e.g. WIF/SOL pool)..."
            className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:w-auto sm:min-w-[240px] lg:min-h-0 lg:py-1.5"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-accent bg-tq-accent-soft px-3 py-1 text-xs font-semibold text-tq-accent hover:opacity-90 lg:min-h-0 lg:py-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            Inject Pool
          </button>
        </form>
      )}

      {p.customNote && (
        <div
          role="alert"
          className="rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-2 text-[11px] text-tq-neg"
        >
          {p.customNote}
        </div>
      )}

      <BacktestParamGrid
        mode={p.mode}
        strategy={p.strategy}
        setStrategy={p.setStrategy}
        timeframe={p.timeframe}
        setTimeframe={p.setTimeframe}
        executionTiming={p.executionTiming}
        setExecutionTiming={p.setExecutionTiming}
        capital={p.capital}
        setCapital={p.setCapital}
        feeBps={p.feeBps}
        setFeeBps={p.setFeeBps}
        stopLossPct={p.stopLossPct}
        setStopLossPct={p.setStopLossPct}
        stressMultiplier={p.stressMultiplier}
        setStressMultiplier={p.setStressMultiplier}
        loading={p.loading}
        onRun={p.onRun}
      />

      <SavedPresetsBar
        kind="pool"
        currentValue={p.poolAddress}
        defaultLabel={PRESET_POOLS.find((x) => x.address === p.poolAddress)?.pair}
        onSelectValue={(val) => {
          p.setMode('single');
          p.setPoolAddress(val);
          p.setSearchQuery(val);
        }}
      />
    </div>
  );
}
