'use client';

import React, { useState } from 'react';
import { Play } from 'lucide-react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import { parseBoundedNumber } from '@/domain/shared/validation-ui';

export function BacktestParamGrid({
  mode,
  strategy,
  setStrategy,
  timeframe,
  setTimeframe,
  executionTiming,
  setExecutionTiming,
  capital,
  setCapital,
  feeBps,
  setFeeBps,
  stopLossPct,
  setStopLossPct,
  stressMultiplier,
  setStressMultiplier,
  loading,
  onRun,
}: {
  mode: 'single' | 'basket';
  strategy: BacktestStrategyId;
  setStrategy: (s: BacktestStrategyId) => void;
  timeframe: 'hour' | '4h' | 'day' | 'minute';
  setTimeframe: (t: 'hour' | '4h' | 'day' | 'minute') => void;
  executionTiming: 'close' | 'next_open';
  setExecutionTiming: (v: 'close' | 'next_open') => void;
  capital: number;
  setCapital: (n: number) => void;
  feeBps: number;
  setFeeBps: (n: number) => void;
  stopLossPct: number;
  setStopLossPct: (n: number) => void;
  stressMultiplier: number;
  setStressMultiplier: (n: number) => void;
  loading: boolean;
  onRun: () => void;
}) {
  const [capitalInput, setCapitalInput] = useState(String(capital));
  const [feeInput, setFeeInput] = useState(String(feeBps));
  const [stopInput, setStopInput] = useState(String(stopLossPct));
  const [capErr, setCapErr] = useState<string | null>(null);
  const [feeErr, setFeeErr] = useState<string | null>(null);
  const [stopErr, setStopErr] = useState<string | null>(null);

  const paramWarning = capErr || feeErr || stopErr;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Strategy</label>
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as BacktestStrategyId)}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200 lg:min-h-0"
          >
            <option value="ema_breakout">EMA (9/21) Breakout</option>
            <option value="rsi_reversion">RSI (14) Mean-Rev</option>
            <option value="donchian_breakout">Donchian (20/10)</option>
            <option value="zscore_reversion">Z-Score Mean Rev</option>
            <option value="volume_regime">Volume Regime Filter</option>
            <option value="buy_and_hold">Buy &amp; Hold Benchmark</option>
          </select>
        </div>

        {mode === 'single' && (
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Horizon</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as 'hour' | '4h' | 'day' | 'minute')}
              className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200 lg:min-h-0"
            >
              <option value="hour">1h (7d)</option>
              <option value="4h">4h (30d)</option>
              <option value="day">1d (90d)</option>
              <option value="minute">15m (Intraday)</option>
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Fill Timing</label>
          <select
            value={executionTiming}
            onChange={(e) => setExecutionTiming(e.target.value as 'close' | 'next_open')}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1.5 text-xs text-slate-200 lg:min-h-0"
          >
            <option value="close">Bar Close</option>
            <option value="next_open">Next Bar Exec (VWAP)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Capital ($)</label>
          <input
            type="number"
            min={100}
            max={100_000_000}
            step={1000}
            value={capitalInput}
            aria-invalid={Boolean(capErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setCapitalInput(raw);
              const v = parseBoundedNumber(raw, 100, 100_000_000, 'Capital', '$');
              setCapErr(v.warning);
              if (v.valid) setCapital(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200 lg:min-h-0 ${
              capErr ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Fee (bps)</label>
          <input
            type="number"
            min={0}
            max={500}
            value={feeInput}
            aria-invalid={Boolean(feeErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setFeeInput(raw);
              const v = parseBoundedNumber(raw, 0, 500, 'Fee', ' bps');
              setFeeErr(v.warning);
              if (v.valid) setFeeBps(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200 lg:min-h-0 ${
              feeErr ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Stop Loss %</label>
          <input
            type="number"
            min={1}
            max={50}
            value={stopInput}
            aria-invalid={Boolean(stopErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setStopInput(raw);
              const v = parseBoundedNumber(raw, 1, 50, 'Stop Loss', '%');
              setStopErr(v.warning);
              if (v.valid) setStopLossPct(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1.5 font-mono-num text-xs text-slate-200 lg:min-h-0 ${
              stopErr ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
            }`}
          />
        </div>

        <div className="col-span-2 sm:col-span-1">
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Liquidity Stress</label>
          <div className="flex gap-1">
            {[1, 2, 3].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setStressMultiplier(m)}
                className={`min-h-[44px] min-w-[44px] flex-1 rounded border py-1.5 font-mono-num text-xs font-medium lg:min-h-0 lg:min-w-0 ${
                  stressMultiplier === m
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}x
              </button>
            ))}
          </div>
        </div>

        <div className="col-span-2 flex items-end sm:col-span-1">
          <button
            type="button"
            onClick={onRun}
            disabled={loading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 lg:min-h-0"
          >
            <Play className="h-3.5 w-3.5" />
            {loading ? 'Running...' : 'Run Audit'}
          </button>
        </div>
      </div>

      {paramWarning && (
        <div
          role="alert"
          className="rounded border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300"
        >
          {paramWarning}
        </div>
      )}
    </>
  );
}
