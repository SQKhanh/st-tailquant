'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldAlert, ShieldCheck } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { WalletHistoricalPnlSummary, WalletRiskReport } from '@/domain/portfolio/types';
import { fmtNegUsd, fmtNum, fmtPrice, fmtUsd, shortAddr } from '@/domain/shared/format';

export function WalletHoldingsSection({
  report,
  historicalPnl,
}: {
  report: WalletRiskReport;
  historicalPnl: WalletHistoricalPnlSummary | null;
}) {
  const [showUnpricedDust, setShowUnpricedDust] = useState(false);
  const pricedHoldings = report.holdings.filter((h) => h.valueUsd > 0);
  const dustHoldings = report.holdings.filter((h) => h.valueUsd <= 0);

  return (
    <div className="space-y-4">
      {historicalPnl && (
        <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                Historical Onchain Wallet PnL &amp; Token Attribution
                <QuantTooltip
                  label="CoinGecko Wallet Analyst PnL"
                  summary="Realized and unrealized swap PnL computed across historical Solana DEX trades."
                />
              </h3>
              {historicalPnl.totalTokensTraded === 0 && (
                <span className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-[10px] text-slate-400">
                  {report.isExecutableAccount
                    ? 'Program Account (Executable) · No Indexed DEX Swap History'
                    : 'No Indexed DEX Swap History'}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              Source: CoinGecko Analyst <code className="text-slate-300">/onchain/wallets/.../pnl</code>
            </span>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4 font-mono-num">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Realized PnL</div>
              <div className={`mt-0.5 text-base font-semibold ${historicalPnl.totalRealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtUsd(historicalPnl.totalRealizedPnlUsd)}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Unrealized PnL</div>
              <div className={`mt-0.5 text-base font-semibold ${historicalPnl.totalUnrealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtUsd(historicalPnl.totalUnrealizedPnlUsd)}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Lifetime Tokens Traded</div>
              <div className="mt-0.5 text-base font-semibold text-cyan-300">
                {historicalPnl.totalTokensTraded.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Est. Exit Haircut</div>
              <div className="mt-0.5 text-base font-semibold text-amber-400">
                {fmtNegUsd(report.estimatedExitHaircutUsd)}
              </div>
            </div>
          </div>

          {historicalPnl.tokenStats.length > 0 && (
            <div className="max-h-44 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-tq-surface text-[10px] uppercase text-slate-400">
                  <tr className="border-b border-tq-border">
                    <th className="py-1.5 pr-3">Token</th>
                    <th className="py-1.5 pr-3 text-right">Realized PnL</th>
                    <th className="py-1.5 pr-3 text-right">Unrealized</th>
                    <th className="py-1.5 pr-3 text-right">Avg Buy / Sell</th>
                    <th className="py-1.5 text-right">Swaps (B / S)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono-num text-[11px]">
                  {historicalPnl.tokenStats.map((ts) => (
                    <tr key={ts.address} className="hover:bg-slate-800/30">
                      <td className="py-1.5 pr-3 font-sans font-semibold text-slate-200">{ts.symbol}</td>
                      <td className={`py-1.5 pr-3 text-right ${ts.realizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {fmtUsd(ts.realizedPnlUsd)}
                      </td>
                      <td className={`py-1.5 pr-3 text-right ${(ts.unrealizedPnlUsd ?? 0) >= 0 ? 'text-slate-300' : 'text-rose-400'}`}>
                        {ts.unrealizedPnlUsd !== null ? fmtUsd(ts.unrealizedPnlUsd) : '—'}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {ts.avgBuyPriceUsd ? fmtPrice(ts.avgBuyPriceUsd) : '—'} / {ts.avgSellPriceUsd ? fmtPrice(ts.avgSellPriceUsd) : '—'}
                      </td>
                      <td className="py-1.5 text-right text-slate-400">
                        {ts.buyCount.toLocaleString()}B / {ts.sellCount.toLocaleString()}S
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Onchain Holdings &amp; Liquidity Exit Risk ({shortAddr(report.address, 6, 6)})
          </h3>
          <span className="rounded bg-slate-800/80 px-2 py-0.5 font-mono-num text-[10px] text-cyan-300">
            * Empirical 30d OLS β (CoinGecko OHLCV)
          </span>
        </div>

        <div className="max-h-72 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-tq-surface text-[11px] uppercase text-slate-400">
              <tr className="border-b border-tq-border">
                <th className="py-2 pr-3">Token</th>
                <th className="py-2 pr-3">Bucket</th>
                <th className="py-2 pr-3 text-right">Balance</th>
                <th className="py-2 pr-3 text-right">Price</th>
                <th className="py-2 pr-3 text-right">Value USD</th>
                <th className="py-2 pr-3 text-right">Weight</th>
                <th className="py-2 pr-3 text-right normal-case">β (30d)</th>
                <th className="py-2 pr-3 text-right">Exit / TVL</th>
                <th className="py-2 text-right">Authority / Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {pricedHoldings.map((h) => (
                <tr key={h.mint} className="hover:bg-slate-800/30">
                  <td className="py-1.5 pr-3 font-sans">
                    <div className="font-semibold text-slate-200">{h.symbol}</div>
                    <div className="font-mono-num text-[10px] text-slate-500">{shortAddr(h.mint)}</div>
                  </td>
                  <td className="py-1.5 pr-3 font-sans text-[11px] text-slate-300">{h.bucket}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">
                    {fmtNum(h.uiAmount, h.uiAmount > 100 ? 1 : 4)}
                  </td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{fmtPrice(h.priceUsd)}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-100">{fmtUsd(h.valueUsd)}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{h.weightPct.toFixed(1)}%</td>
                  <td className={`py-1.5 pr-3 text-right ${h.betaSource === '30d_ohlcv' ? 'text-cyan-300' : 'text-slate-300'}`}>
                    {h.betaVsSol.toFixed(2)}
                    <span className="ml-0.5 text-[9px] text-cyan-400">{h.betaSource === '30d_ohlcv' ? '*' : ''}</span>
                  </td>
                  <td className="py-1.5 pr-3 text-right text-slate-400">
                    {h.bucket === 'STABLE'
                      ? 'CASH (1:1)'
                      : h.exitImpactPct !== null
                        ? `${h.exitImpactPct.toFixed(2)}%`
                        : '—'}
                  </td>
                  <td className="py-1.5 text-right font-sans">
                    <div className="inline-flex items-center gap-1">
                      {h.liquidityFlag === 'THIN_EXIT' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                          <ShieldAlert className="h-3 w-3" /> Thin Exit
                        </span>
                      ) : h.liquidityFlag === 'SETTLEMENT' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-300">
                          <ShieldCheck className="h-3 w-3" /> SETTLEMENT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          <ShieldCheck className="h-3 w-3" /> {h.liquidityFlag}
                        </span>
                      )}
                      {h.freezeAuthorityActive && h.bucket === 'LONG_TAIL' && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                          FreezeAuth
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {report.residualHoldingsSummary && report.residualHoldingsSummary.count > 0 && (
          <div className="mt-3 rounded-lg border border-tq-border bg-tq-surface-alt px-3 py-2 text-[11px] text-slate-300">
            + <strong>{report.residualHoldingsSummary.count}</strong> long-tail priced positions totaling{' '}
            <span className="font-mono-num text-emerald-300">
              {fmtUsd(report.residualHoldingsSummary.totalValueUsd)}
            </span>{' '}
            (est. exit haircut{' '}
            <span className="font-mono-num text-amber-300">
              {fmtNegUsd(report.residualHoldingsSummary.estimatedHaircutUsd)}
            </span>
            ) — 100% included in NAV, HHI &amp; Stress Scenarios.
          </div>
        )}

        {dustHoldings.length > 0 && (
          <div className="mt-3 border-t border-tq-border pt-2">
            <button
              type="button"
              onClick={() => setShowUnpricedDust((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-200 lg:min-h-0"
            >
              {showUnpricedDust ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showUnpricedDust ? 'Hide' : 'Show'} {dustHoldings.length} unpriced dust accounts ($0.00)
            </button>
            {showUnpricedDust && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {dustHoldings.map((d) => (
                  <span key={d.mint} className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 font-mono-num text-[10px] text-slate-500">
                    {d.symbol} ({shortAddr(d.mint)}) · {fmtNum(d.uiAmount, 2)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
