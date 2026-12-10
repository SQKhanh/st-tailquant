'use client';

import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { CrossDexDislocationRow } from '@/domain/execution/cross-dex';
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';

export function CrossDexDislocationPanel({
  rows,
  symbol,
}: {
  rows: CrossDexDislocationRow[];
  symbol: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
          <ArrowLeftRight className="h-4 w-4 text-cyan-400" />
          Multi-DEX Dislocation Audit (Orca / Raydium / Meteora · $5K Clip)
          <QuantTooltip
            label="Headline Spread vs Net Executable Arbitrage"
            summary="Compares the cheapest vs richest active DEX pool for each pair, then deducts combined LP pool fees, $5K reserve depth impact, and 2 bps Solana Jito/priority fee."
            formula="Net_Spread_bps = max(0, Gross_bps − PoolFees_bps − Impact_bps − Priority_2bps)"
          />
        </h3>
        <span className="font-mono-num text-[11px] text-slate-400">
          {rows.length} multi-DEX pair{rows.length === 1 ? '' : 's'} scanned for {symbol}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3 text-xs text-slate-400">
          No clean multi-DEX pair overlap with reserve ≥ $5,000 found for {symbol} right now.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono-num">
            <thead className="border-b border-tq-border text-[10px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">Pair</th>
                <th className="py-2 pr-3">Buy Venue → Sell Venue</th>
                <th className="py-2 pr-3 text-right">Min Reserve</th>
                <th className="py-2 pr-3 text-right">Gross Spread</th>
                <th className="py-2 pr-3 text-right">Fees + Impact + Tip</th>
                <th className="py-2 pr-3 text-right">Net Executable</th>
                <th className="py-2 text-right">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.slice(0, 6).map((r) => (
                <tr key={`${r.pair}-${r.buyPoolAddress}-${r.sellPoolAddress}`}>
                  <td className="py-2 pr-3 font-sans font-semibold text-slate-200">{r.pair}</td>
                  <td className="py-2 pr-3 text-slate-300">
                    <span className="text-emerald-300">{r.buyDex}</span> ({fmtPrice(r.buyPriceUsd)}){' '}
                    <span className="text-slate-500">→</span>{' '}
                    <span className="text-amber-300">{r.sellDex}</span> ({fmtPrice(r.sellPriceUsd)})
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-400">{fmtUsd(r.minReserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-amber-300">{fmtNum(r.grossSpreadBps, 1)} bps</td>
                  <td className="py-2 pr-3 text-right text-rose-300">
                    −{fmtNum(r.totalFrictionBps, 1)} bps
                    <span className="ml-1 text-[10px] text-slate-500">
                      ({fmtNum(r.poolFeesBps, 0)}+{fmtNum(r.estimatedImpactBps, 1)}+{r.priorityFeeBps})
                    </span>
                  </td>
                  <td className={`py-2 pr-3 text-right font-bold ${r.isNetExecutable ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {fmtNum(r.netExecutableSpreadBps, 1)} bps
                  </td>
                  <td className="py-2 text-right">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        r.isNetExecutable
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-tq-surface-alt text-slate-400'
                      }`}
                    >
                      {r.isNetExecutable ? 'EXECUTABLE' : 'FEE-EATEN'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
