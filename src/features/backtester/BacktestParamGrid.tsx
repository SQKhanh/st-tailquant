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

        <div>
          <label htmlFor="bt-capital" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Capital ($)</label>
          <input id="bt-capital"
            type="number"
            min={100}
            max={10_000_000}
            step={1}
            value={capitalInput}
            aria-invalid={Boolean(capErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setCapitalInput(raw);
              const v = parseBoundedNumber(raw, 100, 10_000_000, 'Capital', '$');
              setCapErr(v.warning ?? (Number.isInteger(v.parsed) ? null : "Use a whole number."));
              if (v.valid && Number.isInteger(v.parsed)) setCapital(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0 ${
              capErr ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label htmlFor="bt-fee" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Fee (bps, 0 = pool)</label>
          <input id="bt-fee"
            type="number"
            min={0}
            max={500}
            value={feeInput}
            aria-invalid={Boolean(feeErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setFeeInput(raw);
              const v = parseBoundedNumber(raw, 0, 500, 'Fee', ' bps');
              setFeeErr(v.warning ?? (Number.isInteger(v.parsed) ? null : "Use a whole number."));
              if (v.valid && Number.isInteger(v.parsed)) setFeeBps(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0 ${
              feeErr ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
            }`}
          />
        </div>

        <div>
          <label htmlFor="bt-stop" className="mb-0.5 block text-[11px] font-medium text-tq-muted">Stop Loss %</label>
          <input id="bt-stop"
            type="number"
            min={1}
            max={50}
            value={stopInput}
            aria-invalid={Boolean(stopErr)}
            onChange={(e) => {
              const raw = e.target.value;
              setStopInput(raw);
              const v = parseBoundedNumber(raw, 1, 50, 'Stop Loss', '%');
              setStopErr(v.warning ?? (Number.isInteger(v.parsed) ? null : "Use a whole number."));
              if (v.valid && Number.isInteger(v.parsed)) setStopLossPct(v.clampedValue);
            }}
            className={`min-h-[44px] w-full rounded border bg-tq-surface-alt px-2 py-1 tnum text-xs text-tq-ink lg:min-h-0 ${
              stopErr ? 'border-[var(--tq-neg)] ring-1 ring-[var(--tq-neg)]' : 'border-tq-border'
            }`}
          />
        </div>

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
          {paramWarning} Showing last valid inputs.
        </div>
      )}
    </div>
  );
}
