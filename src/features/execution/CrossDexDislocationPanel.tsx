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
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
          <ArrowLeftRight className="h-4 w-4 text-tq-info" />
          Multi-DEX Dislocation Audit (Orca / Raydium / Meteora · $5K Clip)
          <QuantTooltip
            label="Headline Spread vs Net Executable Arbitrage"
            summary="Compares the cheapest vs richest active DEX pool for each pair, then deducts combined LP pool fees, $5K reserve depth impact, and 2 bps Solana Jito/priority fee."
            formula="Net_Spread_bps = max(0, Gross_bps − PoolFees_bps − Impact_bps − Priority_2bps)"
          />
        </h3>
        <span className="tnum text-[11px] text-tq-muted">
          {rows.length} multi-DEX pair{rows.length === 1 ? '' : 's'} scanned for {symbol}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="rounded border border-tq-border bg-tq-surface-alt p-3 text-xs text-tq-muted">
          No clean multi-DEX pair overlap with reserve ≥ $5,000 found for {symbol} right now.
        </div>
      ) : (
        <div tabIndex={0} className="overflow-x-auto">
          <table className="w-full text-left text-xs tnum">
            <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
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
            <tbody className="divide-y divide-tq-border">
              {rows.slice(0, 6).map((r) => (
                <tr key={`${r.pair}-${r.buyPoolAddress}-${r.sellPoolAddress}`}>
                  <td className="py-2 pr-3 font-sans font-semibold text-tq-ink">{r.pair}</td>
                  <td className="py-2 pr-3 text-tq-ink">
                    <span className="text-tq-pos">{r.buyDex}</span> ({fmtPrice(r.buyPriceUsd)}){' '}
                    <span className="text-tq-muted">→</span>{' '}
                    <span className="text-tq-warn">{r.sellDex}</span> ({fmtPrice(r.sellPriceUsd)})
                  </td>
                  <td className="py-2 pr-3 text-right text-tq-muted">{fmtUsd(r.minReserveUsd, true)}</td>
                  <td className="py-2 pr-3 text-right text-tq-warn">{fmtNum(r.grossSpreadBps, 1)} bps</td>
                  <td className="py-2 pr-3 text-right text-tq-neg">
                    −{fmtNum(r.totalFrictionBps, 1)} bps
                    <span className="ml-1 text-[10px] text-tq-muted">
                      ({fmtNum(r.poolFeesBps, 0)}+{fmtNum(r.estimatedImpactBps, 1)}+{r.priorityFeeBps})
                    </span>
                  </td>
                  <td className={`py-2 pr-3 text-right font-bold ${r.isNetExecutable ? 'text-tq-pos' : 'text-tq-muted'}`}>
                    {fmtNum(r.netExecutableSpreadBps, 1)} bps
                  </td>
                  <td className="py-2 text-right">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        r.isNetExecutable
                          ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                          : 'border-tq-border bg-tq-surface-alt text-tq-muted'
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
