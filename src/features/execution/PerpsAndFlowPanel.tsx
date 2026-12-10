'use client';

import React from 'react';
import { Activity, Flame } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { DerivativesDivergenceReport, TradeFlowSummary } from '@/domain/execution/types';
import { fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/domain/shared/format';

export function PerpsAndFlowPanel({
  derivatives,
  tradeFlow,
  symbol,
}: {
  derivatives: DerivativesDivergenceReport | null;
  tradeFlow: TradeFlowSummary;
  symbol: string;
}) {
  const regimeBadge =
    derivatives?.regime === 'CROWDED_LONG'
      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
      : derivatives?.regime === 'CROWDED_SHORT'
        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
        : derivatives?.regime === 'BASIS_DISLOCATION'
          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

  return (
    <div className="min-w-0 space-y-4">
      {derivatives && (
        <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Global Perpetuals Funding &amp; Solana DEX Basis ({derivatives.baseSymbol}
                {derivatives.isSolanaBenchmark ? ' Ecosystem Benchmark' : ''})
              </h3>
              {derivatives.isSolanaBenchmark && derivatives.requestedSymbol && (
                <p className="mt-0.5 font-mono-num text-[10px] text-amber-300">
                  No direct {derivatives.requestedSymbol} perp found in CoinGecko Top-100 OI — displaying SOL benchmark basis vs SOL spot (${derivatives.solanaDexSpotUsd.toFixed(2)}).
                </p>
              )}
            </div>
            <span className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${regimeBadge}`}>
              {derivatives.regime} · {derivatives.venueCount} Venues
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 font-mono-num">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">OI-Weighted Funding (8h)</div>
              <div className="mt-0.5 text-base font-semibold text-amber-300">
                {fmtPct(derivatives.oiWeightedFundingPct)}
              </div>
              <div className="text-[10px] text-slate-500">
                Ann. {fmtPct(derivatives.annualizedFundingPct)}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Global Open Interest</div>
              <div className="mt-0.5 text-base font-semibold text-cyan-300">
                {fmtUsd(derivatives.totalOpenInterestUsd, true)}
              </div>
              <div className="text-[10px] text-slate-500">24h Vol {fmtUsd(derivatives.totalVolume24hUsd, true)}</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Perp vs DEX Basis</div>
              <div className="mt-0.5 text-base font-semibold text-slate-100">
                {derivatives.avgDexBasisBps >= 0 ? '+' : ''}
                {derivatives.avgDexBasisBps.toFixed(1)} bps
              </div>
              <div className="text-[10px] text-slate-500">Ref {fmtPrice(derivatives.solanaDexSpotUsd)}</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Top Perp Venue</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-200 truncate">
                {derivatives.tickers[0]?.market || 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500">{derivatives.tickers[0]?.symbol || symbol}</div>
            </div>
          </div>
        </div>
      )}

      <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Activity className="h-3.5 w-3.5 text-cyan-400" />
            Live Pool Order Flow ({tradeFlow.totalTrades} Swaps &gt; $100)
          </h3>
          <span className="font-mono-num text-[11px] text-slate-400">
            Vol {fmtUsd(tradeFlow.totalVolumeUsd, true)} · {tradeFlow.buyCount}B / {tradeFlow.sellCount}S
          </span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-5 font-mono-num">
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Order Flow Imbalance</div>
            <div className={`mt-0.5 text-base font-semibold ${tradeFlow.orderFlowImbalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtPct(tradeFlow.orderFlowImbalance * 100)}
            </div>
            <div className="text-[10px] text-slate-500">Buy {fmtUsd(tradeFlow.buyVolumeUsd, true)}</div>
          </div>
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
              <span>VWAP Spread</span>
              <QuantTooltip label="Buy vs Sell VWAP Spread" summary="Volume-weighted buyer vs seller fill divergence." />
            </div>
            <div className="mt-0.5 text-base font-semibold text-amber-400">{tradeFlow.vwapSpreadBps.toFixed(1)} bps</div>
            <div className="text-[10px] text-slate-500">Buy vs Sell VWAP</div>
          </div>
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Median / P95 Print</div>
            <div className="mt-0.5 text-base font-semibold text-slate-100">{fmtUsd(tradeFlow.medianTradeUsd, true)}</div>
            <div className="text-[10px] text-slate-500">P95 {fmtUsd(tradeFlow.p95TradeUsd, true)}</div>
          </div>
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Whale Flow (&gt;$5K)</div>
            <div className="mt-0.5 text-base font-semibold text-cyan-400">{tradeFlow.whaleSharePct.toFixed(1)}%</div>
            <div className="text-[10px] text-slate-500">Share of sampled vol</div>
          </div>
          <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Anomalous Prints</div>
            <div className={`mt-0.5 text-base font-semibold ${tradeFlow.anomalousCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {tradeFlow.anomalousCount}
            </div>
            <div className="text-[10px] text-slate-500">Flagged by CoinGecko</div>
          </div>
        </div>

        <div className="max-h-44 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left font-mono-num text-[11px]">
            <thead className="sticky top-0 bg-tq-surface text-slate-400">
              <tr className="border-b border-tq-border">
                <th className="py-1.5 pr-3">Time UTC</th>
                <th className="py-1.5 pr-3">Side</th>
                <th className="py-1.5 pr-3 text-right">Notional</th>
                <th className="py-1.5 pr-3 text-right">Fill Price</th>
                <th className="py-1.5 text-right">Maker / Taker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {tradeFlow.recentPrints.slice(0, 12).map((p) => (
                <tr key={p.txHash} className="hover:bg-slate-800/30">
                  <td className="py-1 pr-3 text-slate-400">{p.timestamp.slice(11, 19)}</td>
                  <td className={`py-1 pr-3 font-semibold uppercase ${p.kind === 'buy' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {p.kind}
                  </td>
                  <td className="py-1 pr-3 text-right text-slate-200">{fmtUsd(p.volumeUsd)}</td>
                  <td className="py-1 pr-3 text-right text-slate-300">{fmtPrice(p.priceUsd)}</td>
                  <td className="py-1 text-right text-slate-500">{shortAddr(p.trader)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
