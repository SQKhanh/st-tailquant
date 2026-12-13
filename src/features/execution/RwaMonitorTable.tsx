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

  const sessionTone =
    equitySession.badgeTone === 'emerald'
      ? 'text-tq-pos'
      : equitySession.badgeTone === 'cyan'
        ? 'text-tq-info'
        : equitySession.badgeTone === 'rose'
          ? 'text-tq-neg'
          : 'text-tq-warn';

  return (
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <Building2 className="h-3.5 w-3.5 text-tq-info" />
            Tokenized Stocks &amp; RWA Liquidity Monitor (Solana DEX vs CoinGecko Global Index Spread)
            <QuantTooltip
              label="Solana DEX vs CoinGecko Global Index Spread"
              summary="Compares Solana on-chain pool pricing against CoinGecko aggregated RWA index spot (non-NYSE direct feed), deducting pool-reserve-adjusted round-trip swap slippage + priority tx costs."
              formula="Net_Arb = max(0, |Gross_Spread| − Pool_Adjusted_RoundTrip_bps)"
            />
          </h3>
          <span
            title={equitySession.riskNote}
            className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${sessionTone}`}
          >
            US Session: {equitySession.label} ({equitySession.etTimeFormatted})
          </span>
        </div>

        {onJumpToBacktest && (
          <button
            type="button"
            onClick={() => onJumpToBacktest('49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6')}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-medium text-tq-info hover:border-tq-accent lg:min-h-0 sm:px-2 sm:py-0.5"
          >
            Backtest NVDAx/USDC <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>

      <div tabIndex={0} className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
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
          <tbody className="divide-y divide-tq-border tnum">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-tq-elevated/40">
                <td className="py-2 pr-3 font-sans">
                  <span className="font-semibold text-tq-ink">{row.symbol}</span>{' '}
                  <span className="text-[11px] text-tq-muted">{row.name}</span>
                </td>
                <td className="py-2 pr-3 text-right text-tq-ink">{fmtPrice(row.priceUsd)}</td>
                <td className="py-2 pr-3 text-right text-tq-info">
                  {row.solanaOnchainPriceUsd ? fmtPrice(row.solanaOnchainPriceUsd) : '—'}
                </td>
                <td
                  className={`py-2 pr-3 text-right ${
                    row.premiumBps === undefined
                      ? 'text-tq-muted'
                      : Math.abs(row.premiumBps) > 40
                        ? 'text-tq-warn'
                        : 'text-tq-ink'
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
                      className={row.isExecutableArb ? 'font-semibold text-tq-pos' : 'text-tq-muted'}
                    >
                      {row.netArbSpreadBps > 0 ? `+${row.netArbSpreadBps.toFixed(1)} bps` : '0.0 bps (Sub-Fee)'}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={`py-2 pr-3 text-right ${row.change24hPct >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
                  {fmtPct(row.change24hPct)}
                </td>
                <td className="py-2 text-right text-tq-ink">{fmtUsd(row.volume24hUsd, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
