'use client';

import React from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { TokenizedStockRow } from '@/domain/execution/types';
import { fmtPct, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { getUsEquitySessionStatus } from '@/domain/shared/rwa-session';

export function RwaMonitorTable({
  rows,
  onJumpToBacktest,
}: {
  rows: TokenizedStockRow[];
  onJumpToBacktest?: (poolAddr: string) => void;
}) {
  const equitySession = getUsEquitySessionStatus();

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Building2 className="h-3.5 w-3.5 text-cyan-400" />
            Tokenized Stocks &amp; RWA Liquidity Monitor (Solana DEX vs CoinGecko Global Index Spread)
            <QuantTooltip
              label="Solana DEX vs CoinGecko Global Index Spread"
              summary="Compares Solana on-chain pool pricing against CoinGecko aggregated RWA index spot (non-NYSE direct feed), deducting pool-reserve-adjusted round-trip swap slippage + priority tx costs."
              formula="Net_Arb = max(0, |Gross_Spread| − Pool_Adjusted_RoundTrip_bps)"
            />
          </h3>
          <span
            title={equitySession.riskNote}
            className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
              equitySession.badgeTone === 'emerald'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : equitySession.badgeTone === 'cyan'
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                  : equitySession.badgeTone === 'rose'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            US Session: {equitySession.label} ({equitySession.etTimeFormatted})
          </span>
        </div>

        {onJumpToBacktest && (
          <button
            type="button"
            onClick={() => onJumpToBacktest('49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6')}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20 lg:min-h-0 sm:px-2 sm:py-0.5"
          >
            Backtest NVDAx/USDC <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] uppercase text-slate-400">
            <tr>
              <th className="py-2 pr-3">Asset</th>
              <th className="py-2 pr-3 text-right">Global Spot</th>
              <th className="py-2 pr-3 text-right">Solana DEX Price</th>
              <th className="py-2 pr-3 text-right">Gross Spread</th>
              <th className="py-2 pr-3 text-right">Net Arb (After Cost)</th>
              <th className="py-2 pr-3 text-right">24h Change</th>
              <th className="py-2 text-right">24h Volume</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 font-mono-num">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-800/30">
                <td className="py-2 pr-3 font-sans">
                  <span className="font-semibold text-slate-200">{row.symbol}</span>{' '}
                  <span className="text-[11px] text-slate-400">{row.name}</span>
                </td>
                <td className="py-2 pr-3 text-right text-slate-200">{fmtPrice(row.priceUsd)}</td>
                <td className="py-2 pr-3 text-right text-cyan-300">
                  {row.solanaOnchainPriceUsd ? fmtPrice(row.solanaOnchainPriceUsd) : '—'}
                </td>
                <td
                  className={`py-2 pr-3 text-right ${
                    row.premiumBps === undefined
                      ? 'text-slate-500'
                      : Math.abs(row.premiumBps) > 40
                        ? 'text-amber-400'
                        : 'text-slate-300'
                  }`}
                >
                  {row.premiumBps !== undefined
                    ? `${row.premiumBps > 0 ? '+' : ''}${row.premiumBps.toFixed(1)} bps`
                    : row.solanaMint
                      ? 'No DEX pool'
                      : 'Off-chain / EVM'}
                </td>
                <td className="py-2 pr-3 text-right">
                  {row.netArbSpreadBps !== undefined ? (
                    <span
                      title={`Round-trip cost deducted: ${row.estimatedRoundTripCostBps ?? 20} bps`}
                      className={row.isExecutableArb ? 'font-semibold text-emerald-400' : 'text-slate-500'}
                    >
                      {row.netArbSpreadBps > 0 ? `+${row.netArbSpreadBps.toFixed(1)} bps` : '0.0 bps (Sub-Fee)'}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={`py-2 pr-3 text-right ${row.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(row.change24hPct)}
                </td>
                <td className="py-2 text-right text-slate-300">{fmtUsd(row.volume24hUsd, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
