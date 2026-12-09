'use client';

import React from 'react';
import { Download, Play, Plus, Search } from 'lucide-react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import { fmtUsd } from '@/domain/shared/format';
import { PRESET_POOLS } from '@/domain/shared/presets';
import type { SolanaPoolSummary } from '@/domain/shared/types';

interface CohortControlsProps {
  mode: 'single' | 'basket';
  setMode: (m: 'single' | 'basket') => void;
  poolAddress: string;
  setPoolAddress: (addr: string) => void;
  strategy: BacktestStrategyId;
  setStrategy: (s: BacktestStrategyId) => void;
  timeframe: 'hour' | 'day' | 'minute';
  setTimeframe: (t: 'hour' | 'day' | 'minute') => void;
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
}

export function CohortControls(p: CohortControlsProps) {
  return (
    <div className="space-y-3 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => p.setMode('basket')}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
              p.mode === 'basket'
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
            }`}
          >
            Unbiased Cohort (Live + Dead)
          </button>
          <button
            type="button"
            onClick={() => p.setMode('single')}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
              p.mode === 'single'
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
            }`}
          >
            Single Pool Audit
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={p.onExportCsv}
            className="inline-flex items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs text-slate-300 hover:border-cyan-500/50"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={p.onExportJson}
            className="inline-flex items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs text-slate-300 hover:border-emerald-500/50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Export JSON
          </button>
        </div>
      </div>

      {p.mode === 'single' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Pools:
            </span>
            {PRESET_POOLS.map((pool) => (
              <button
                key={pool.address}
                type="button"
                onClick={() => p.setPoolAddress(pool.address)}
                className={`rounded border px-2 py-1 text-xs font-medium transition ${
                  p.poolAddress === pool.address
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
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
              type="text"
              value={p.searchQuery}
              onChange={(e) => p.setSearchQuery(e.target.value)}
              placeholder="Search pool ticker (BONK, WIF, NVDAx) or paste 44-char pool address..."
              className="w-full min-w-0 flex-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={p.searching}
              className="inline-flex items-center gap-1 rounded-md border border-tq-border bg-tq-elevated px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/50"
            >
              <Search className="h-3.5 w-3.5" />
              {p.searching ? '...' : 'Load'}
            </button>
          </form>

          {p.searchResults.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {p.searchResults.slice(0, 6).map((sr) => (
                <button
                  key={sr.address}
                  type="button"
                  onClick={() => {
                    p.setPoolAddress(sr.address);
                    p.setSearchResults([]);
                  }}
                  className="rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-500/50"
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
            type="text"
            value={p.customInput}
            onChange={(e) => p.setCustomInput(e.target.value)}
            placeholder="Inject custom Solana pool into Unbiased Cohort (e.g. WIF/SOL pool)..."
            className="min-w-[240px] flex-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            Inject Pool
          </button>
        </form>
      )}

      {p.customNote && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-300">
          {p.customNote}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Strategy</label>
          <select
            value={p.strategy}
            onChange={(e) => p.setStrategy(e.target.value as BacktestStrategyId)}
            className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200"
          >
            <option value="ema_breakout">EMA (9/21) Breakout</option>
            <option value="zscore_reversion">Z-Score Mean Rev</option>
            <option value="volume_regime">Volume Regime Filter</option>
          </select>
        </div>

        {p.mode === 'single' && (
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Horizon</label>
            <select
              value={p.timeframe}
              onChange={(e) => p.setTimeframe(e.target.value as 'hour' | 'day' | 'minute')}
              className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200"
            >
              <option value="hour">1h (7d)</option>
              <option value="day">1d (90d)</option>
              <option value="minute">15m (Intraday)</option>
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Fill Timing</label>
          <select
            value={p.executionTiming}
            onChange={(e) => p.setExecutionTiming(e.target.value as 'close' | 'next_open')}
            className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200"
          >
            <option value="close">Bar Close</option>
            <option value="next_open">Next Bar Open</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Capital ($)</label>
          <input
            type="number"
            min={100}
            step={1000}
            value={p.capital}
            onChange={(e) => p.setCapital(Number(e.target.value) || 10_000)}
            className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Fee (bps)</label>
          <input
            type="number"
            min={0}
            max={500}
            value={p.feeBps}
            onChange={(e) => p.setFeeBps(Number(e.target.value) || 25)}
            className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Stop Loss %</label>
          <input
            type="number"
            min={1}
            max={50}
            value={p.stopLossPct}
            onChange={(e) => p.setStopLossPct(Number(e.target.value) || 8)}
            className="w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Liquidity Stress</label>
          <div className="flex gap-1">
            {[1, 2, 3].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => p.setStressMultiplier(m)}
                className={`flex-1 rounded border py-1.5 font-mono-num text-xs font-medium ${
                  p.stressMultiplier === m
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={p.onRun}
            disabled={p.loading}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {p.loading ? 'Running...' : 'Run Audit'}
          </button>
        </div>
      </div>
    </div>
  );
}
