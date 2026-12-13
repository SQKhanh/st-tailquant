'use client';

import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { BacktestResult, StrategyBenchmarkRow } from '@/domain/backtest/types';
import { fmtNegPct, fmtNegUsd, fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/domain/shared/format';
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
    <div className="space-y-3">
      {benchmarks && benchmarks.length > 0 && (
        <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
          <h3 className="mb-2 text-xs font-semibold text-tq-ink">
            Cross-Strategy Benchmark (Same Live OHLCV + Friction)
          </h3>
          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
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
              <tbody className="divide-y divide-tq-border tnum">
                {benchmarks.map((b) => (
                  <tr
                    key={b.strategy}
                    onClick={() => onSelectStrategy(b.strategy)}
                    className={`cursor-pointer hover:bg-tq-elevated/60 ${
                      b.strategy === activeStrategy ? 'bg-tq-accent-soft' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 font-sans font-medium text-tq-ink">{b.label}</td>
                    <td className="py-2 pr-3 text-right text-tq-ink">{fmtPct(b.grossReturnPct)}</td>
                    <td className="py-2 pr-3 text-right text-tq-warn">
                      {fmtNegPct(Math.abs(b.costDragPct), 2)}
                    </td>
                    <td className={`py-2 pr-3 text-right font-semibold ${b.netReturnPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                      {fmtPct(b.netReturnPct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-neg">{fmtNegPct(b.maxDrawdownPct, 2)}</td>
                    <td className="py-2 pr-3 text-right text-tq-ink">{fmtNum(b.sharpeRatio)}</td>
                    <td className="py-2 pr-3 text-right text-tq-muted">{fmtNum(b.sortinoRatio)}</td>
                    <td className="py-2 text-right text-tq-muted">{b.tradeCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-tq-ink">
            Audited Decision &amp; Trade Log ({result.trades.length} Fills)
          </h3>
          {pool && (
            <span className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[11px] text-tq-muted">
              {pool.name} · TVL {fmtUsd(pool.reserveUsd, true)} ·{' '}
              <span className="tq-code">{shortAddr(pool.address)}</span>
            </span>
          )}
        </div>

        <div tabIndex={0} className="max-h-64 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-tq-surface text-[11px] font-medium text-tq-muted">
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
            <tbody className="divide-y divide-tq-border tnum">
              {result.trades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center font-sans text-tq-muted">
                    No signal triggers within selected OHLCV window. Try Z-Score or 90d horizon.
                  </td>
                </tr>
              ) : (
                result.trades.map((t) => (
                  <tr key={t.id} className="hover:bg-tq-elevated/40">
                    <td className="py-1.5 pr-3 text-tq-muted">{t.id}</td>
                    <td className="py-1.5 pr-3 text-tq-ink">{t.entryIso.slice(2, 16).replace('T', ' ')}</td>
                    <td className="py-1.5 pr-3 text-tq-ink">{t.exitIso.slice(2, 16).replace('T', ' ')}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPrice(t.entryPrice)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtPrice(t.exitPrice)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtUsd(t.sizeUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-warn">{fmtNegUsd(t.feeUsd + t.slippageUsd)}</td>
                    <td className={`py-1.5 pr-3 text-right font-semibold ${t.netPnlUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                      <span className="inline-flex items-center gap-1">
                        {t.netPnlUsd >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {fmtUsd(t.netPnlUsd)}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-sans text-[11px] text-tq-muted">{t.exitReason}</td>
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
