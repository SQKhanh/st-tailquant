'use client';

import React from 'react';
import { Play } from 'lucide-react';
import type { BacktestStrategyId } from '@/domain/backtest/types';
import type { NumericDraft, draftFields } from './backtestRequest';

export function BacktestParamGrid({
  mode,
  strategy,
  setStrategy,
  timeframe,
  setTimeframe,
  executionTiming,
  setExecutionTiming,
  fields,
  onEdit,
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
  fields: ReturnType<typeof draftFields>;
  onEdit: (key: keyof NumericDraft, raw: string) => void;
  stressMultiplier: number;
  setStressMultiplier: (n: number) => void;
  loading: boolean;
  onRun: () => void;
}) {
  const paramWarning = fields.find(f => f.warning)?.warning;

  return (
    <div className="space-y-2 p-3">
      <div className="grid grid-cols-2 gap-2">
        <div className={mode === 'single' ? '' : 'col-span-2'}>
          <label htmlFor="bt-strategy" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Strategy</label>
          <select id="bt-strategy"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as BacktestStrategyId)}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink lg:min-h-0"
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
            <label htmlFor="bt-horizon" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Horizon</label>
            <select id="bt-horizon"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as 'hour' | '4h' | 'day' | 'minute')}
              className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink lg:min-h-0"
            >
              <option value="hour">1h (7d)</option>
              <option value="4h">4h (30d)</option>
              <option value="day">1d (90d)</option>
              <option value="minute">15m (Intraday)</option>
            </select>
          </div>
        )}

        <div>
          <label htmlFor="bt-fill" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Fill Timing</label>
          <select id="bt-fill"
            value={executionTiming}
            onChange={(e) => setExecutionTiming(e.target.value as 'close' | 'next_open')}
            className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-xs text-tq-ink lg:min-h-0"
          >
            <option value="close">Bar Close</option>
            <option value="next_open">Next Bar Open</option>
          </select>
        </div>

        {fields.map(({ key, label, min, max, raw, warning }) => (
          <div key={key}>
            <label htmlFor={'bt-' + key} className="mb-0.5 block text-[11px] font-medium text-tq-muted">{label}</label>
            <input id={'bt-' + key}
              type="number"
              min={min}
              max={max}
              step={1}
              value={raw}
              aria-invalid={Boolean(warning)}
              onChange={e => onEdit(key, e.target.value)}
              className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0 ${
                warning ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
              }`}
            />
          </div>
        ))}

        <div className="col-span-2 grid grid-cols-12 items-end gap-2 pt-0.5">
          <div className="col-span-7">
            <label className="mb-0.5 block text-[11px] font-medium text-tq-muted">Liquidity Stress</label>
            <div className="flex gap-1">
              {[1, 2, 3].map((m) => (
                <button
                  aria-pressed={stressMultiplier === m} key={m}
                  type="button"
                  onClick={() => setStressMultiplier(m)}
                  className={`min-h-[44px] min-w-[44px] flex-1 rounded border py-1 tnum text-xs font-medium lg:min-h-0 lg:min-w-0 ${
                    stressMultiplier === m
                      ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                      : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
                  }`}
                >
                  {m}x
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-5">
            <button
              type="button"
              onClick={onRun}
              disabled={loading || Boolean(paramWarning)}
              className="tq-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded px-2.5 py-1 text-xs font-semibold lg:min-h-0 lg:py-1.5"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? 'Running...' : 'Run Audit'}
            </button>
          </div>
        </div>
      </div>

      {paramWarning && (
        <div
          role="alert"
          className="rounded border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-2.5 py-1.5 text-[11px] font-medium text-tq-neg"
        >
          {paramWarning} Run and export paused.
        </div>
      )}
    </div>
  );
}
