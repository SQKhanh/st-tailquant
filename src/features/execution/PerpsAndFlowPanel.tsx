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
  const regimeColor =
    derivatives?.regime === 'CROWDED_LONG'
      ? 'text-tq-warn'
      : derivatives?.regime === 'CROWDED_SHORT'
        ? 'text-tq-neg'
        : derivatives?.regime === 'BASIS_DISLOCATION'
          ? 'text-tq-info'
          : 'text-tq-pos';

  return (
    <div className="min-w-0 space-y-3">
      {derivatives && (
        <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
                <Flame className="h-3.5 w-3.5 text-tq-warn" />
                Global Perpetuals Funding &amp; Solana DEX Basis ({derivatives.baseSymbol}
                {derivatives.isSolanaBenchmark ? ' Ecosystem Benchmark' : ''})
              </h3>
              {derivatives.isSolanaBenchmark && derivatives.requestedSymbol && (
                <p className="mt-0.5 tnum text-[11px] text-tq-warn">
                  No direct {derivatives.requestedSymbol} perp found in CoinGecko Top-100 OI — displaying SOL benchmark basis vs SOL spot (${derivatives.solanaDexSpotUsd.toFixed(2)}).
                </p>
              )}
            </div>
            <span className={`rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 tnum text-[10px] font-semibold ${regimeColor}`}>
              {derivatives.regime} · {derivatives.venueCount} Venues
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 tnum">
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">OI-Weighted Funding (8h)</div>
              <div className="mt-0.5 text-base font-semibold text-tq-warn">
                {fmtPct(derivatives.oiWeightedFundingPct)}
              </div>
              <div className="text-[10px] text-tq-muted">
                Ann. {fmtPct(derivatives.annualizedFundingPct)}
              </div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Global Open Interest</div>
              <div className="mt-0.5 text-base font-semibold text-tq-info">
                {fmtUsd(derivatives.totalOpenInterestUsd, true)}
              </div>
              <div className="text-[10px] text-tq-muted">24h Vol {fmtUsd(derivatives.totalVolume24hUsd, true)}</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Perp vs DEX Basis</div>
              <div className="mt-0.5 text-base font-semibold text-tq-ink">
                {derivatives.avgDexBasisBps >= 0 ? '+' : ''}
                {derivatives.avgDexBasisBps.toFixed(1)} bps
              </div>
              <div className="text-[10px] text-tq-muted">Ref {fmtPrice(derivatives.solanaDexSpotUsd)}</div>
            </div>
            <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Top Perp Venue</div>
              <div className="mt-0.5 truncate text-sm font-semibold text-tq-ink">
                {derivatives.tickers[0]?.market || 'N/A'}
              </div>
              <div className="text-[10px] text-tq-muted">{derivatives.tickers[0]?.symbol || symbol}</div>
            </div>
          </div>
        </div>
      )}

      <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            <Activity className="h-3.5 w-3.5 text-tq-info" />
            Live Pool Order Flow ({tradeFlow.totalTrades} Swaps &gt; $100)
          </h3>
          <span className="tnum text-[11px] text-tq-muted">
            Vol {fmtUsd(tradeFlow.totalVolumeUsd, true)} · {tradeFlow.buyCount}B / {tradeFlow.sellCount}S
          </span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5 tnum">
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Order Flow Imbalance</div>
            <div className={`mt-0.5 text-base font-semibold ${tradeFlow.orderFlowImbalance >= 0 ? 'text-tq-pos' : 'text-tq-neg'}`}>
              {fmtPct(tradeFlow.orderFlowImbalance * 100)}
            </div>
            <div className="text-[10px] text-tq-muted">Buy {fmtUsd(tradeFlow.buyVolumeUsd, true)}</div>
          </div>
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-tq-muted">
              <span>VWAP Spread</span>
              <QuantTooltip label="Buy vs Sell VWAP Spread" summary="Volume-weighted buyer vs seller fill divergence." />
            </div>
            <div className="mt-0.5 text-base font-semibold text-tq-warn">{tradeFlow.vwapSpreadBps.toFixed(1)} bps</div>
            <div className="text-[10px] text-tq-muted">Buy vs Sell VWAP</div>
          </div>
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Median / P95 Print</div>
            <div className="mt-0.5 text-base font-semibold text-tq-ink">{fmtUsd(tradeFlow.medianTradeUsd, true)}</div>
            <div className="text-[10px] text-tq-muted">P95 {fmtUsd(tradeFlow.p95TradeUsd, true)}</div>
          </div>
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Whale Flow (&gt;$5K)</div>
            <div className="mt-0.5 text-base font-semibold text-tq-info">{tradeFlow.whaleSharePct.toFixed(1)}%</div>
            <div className="text-[10px] text-tq-muted">Share of sampled vol</div>
          </div>
          <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
            <div className="text-[11px] font-medium text-tq-muted">Anomalous Prints</div>
            <div className={`mt-0.5 text-base font-semibold ${tradeFlow.anomalousCount > 0 ? 'text-tq-neg' : 'text-tq-pos'}`}>
              {tradeFlow.anomalousCount}
            </div>
            <div className="text-[10px] text-tq-muted">Flagged by CoinGecko</div>
          </div>
        </div>

        <div className="max-h-44 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left tnum text-[11px]">
            <thead className="sticky top-0 bg-tq-surface text-tq-muted">
              <tr className="border-b border-tq-border">
                <th className="py-1.5 pr-3">Time UTC</th>
                <th className="py-1.5 pr-3">Side</th>
                <th className="py-1.5 pr-3 text-right">Notional</th>
                <th className="py-1.5 pr-3 text-right">Fill Price</th>
                <th className="py-1.5 text-right">Maker / Taker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tq-border">
              {tradeFlow.recentPrints.slice(0, 12).map((p) => (
                <tr key={p.txHash} className="hover:bg-tq-elevated/40">
                  <td className="py-1 pr-3 text-tq-muted">{p.timestamp.slice(11, 19)}</td>
                  <td className={`py-1 pr-3 font-semibold ${p.kind === 'buy' ? 'text-tq-pos' : 'text-tq-neg'}`}>
                    {p.kind.toUpperCase()}
                  </td>
                  <td className="py-1 pr-3 text-right text-tq-ink">{fmtUsd(p.volumeUsd)}</td>
                  <td className="py-1 pr-3 text-right text-tq-ink">{fmtPrice(p.priceUsd)}</td>
                  <td className="py-1 text-right tq-code text-tq-muted">{shortAddr(p.trader)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
