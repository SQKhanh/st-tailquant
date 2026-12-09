'use client';

import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { BacktestResult, StrategyBenchmarkRow } from '@/domain/backtest/types';
import { fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/domain/shared/format';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export function TradeAuditTable({
  result,
  pool,
  benchmarks,
  activeStrategy,
  onSelectStrategy,
}: {
  result: BacktestResult;
  pool?: SolanaPoolSummary;
  benchmarks?: StrategyBenchmarkRow[];
  activeStrategy: string;
  onSelectStrategy: (s: StrategyBenchmarkRow['strategy']) => void;
}) {
  return (
    <div className="space-y-4">
      {benchmarks && benchmarks.length > 0 && (
        <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            Cross-Strategy Benchmark (Same Live OHLCV + Friction)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Rule</th>
                  <th className="py-2 pr-3 text-right">Gross</th>
                  <th className="py-2 pr-3 text-right">Cost Drag</th>
                  <th className="py-2 pr-3 text-right">Net</th>
                  <th className="py-2 pr-3 text-right">Max DD</th>
                  <th className="py-2 pr-3 text-right">Sharpe</th>
                  <th className="py-2 pr-3 text-right">Sortino</th>
                  <th className="py-2 text-right">Trades</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-num">
                {benchmarks.map((b) => (
                  <tr
                    key={b.strategy}
                    onClick={() => onSelectStrategy(b.strategy)}
                    className={`cursor-pointer hover:bg-slate-800/40 ${
                      b.strategy === activeStrategy ? 'bg-cyan-500/10' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 font-sans font-medium text-slate-200">{b.label}</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{fmtPct(b.grossReturnPct)}</td>
                    <td className="py-2 pr-3 text-right text-amber-400">
                      {Math.abs(b.costDragPct) < 0.005 ? '0.00%' : `-${Math.abs(b.costDragPct).toFixed(2)}%`}
                    </td>
                    <td className={`py-2 pr-3 text-right font-semibold ${b.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {fmtPct(b.netReturnPct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-rose-400">-{b.maxDrawdownPct.toFixed(2)}%</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{fmtNum(b.sharpeRatio)}</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{fmtNum(b.sortinoRatio)}</td>
                    <td className="py-2 text-right text-slate-400">{b.tradeCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Audited Decision &amp; Trade Log ({result.trades.length} Fills)
          </h3>
          {pool && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono-num text-[11px] text-slate-300">
              {pool.name} · TVL {fmtUsd(pool.reserveUsd, true)} · {shortAddr(pool.address)}
            </span>
          )}
        </div>

        <div className="max-h-64 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-tq-surface text-[11px] uppercase text-slate-400">
              <tr className="border-b border-tq-border">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Entry UTC</th>
                <th className="py-2 pr-3">Exit UTC</th>
                <th className="py-2 pr-3 text-right">Entry</th>
                <th className="py-2 pr-3 text-right">Exit</th>
                <th className="py-2 pr-3 text-right">Size</th>
                <th className="py-2 pr-3 text-right">Fee + Slip</th>
                <th className="py-2 pr-3 text-right">Net PnL</th>
                <th className="py-2 text-right">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {result.trades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center font-sans text-slate-500">
                    No signal triggers within selected OHLCV window. Try Z-Score or 90d horizon.
                  </td>
                </tr>
              ) : (
                result.trades.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/30">
                    <td className="py-1.5 pr-3 text-slate-500">{t.id}</td>
                    <td className="py-1.5 pr-3 text-slate-300">{t.entryIso.slice(2, 16).replace('T', ' ')}</td>
                    <td className="py-1.5 pr-3 text-slate-300">{t.exitIso.slice(2, 16).replace('T', ' ')}</td>
                    <td className="py-1.5 pr-3 text-right text-slate-300">{fmtPrice(t.entryPrice)}</td>
                    <td className="py-1.5 pr-3 text-right text-slate-300">{fmtPrice(t.exitPrice)}</td>
                    <td className="py-1.5 pr-3 text-right text-slate-300">{fmtUsd(t.sizeUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-amber-400">-{fmtUsd(t.feeUsd + t.slippageUsd)}</td>
                    <td className={`py-1.5 pr-3 text-right font-semibold ${t.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      <span className="inline-flex items-center gap-1">
                        {t.netPnlUsd >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {fmtUsd(t.netPnlUsd)}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-sans text-[11px] text-slate-400">{t.exitReason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
