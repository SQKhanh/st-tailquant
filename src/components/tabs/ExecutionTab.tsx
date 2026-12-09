'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowLeftRight, Building2, Split } from 'lucide-react';
import { SlippageCurveChart } from '@/components/QuantCharts';
import { fmtPct, fmtPrice, fmtUsd, shortAddr } from '@/lib/format';
import { PRESET_TOKENS } from '@/lib/presets';
import type { SlippageTierPoint, TokenizedStockRow, TradeFlowSummary } from '@/lib/types';

interface ExecutionApiResponse {
  mint: string;
  symbol: string;
  poolAddress: string;
  poolName: string;
  poolReserveUsd: number;
  direction: 'buy' | 'sell';
  referencePriceUsd: number;
  slippageCurve: SlippageTierPoint[];
  twapRecommendation: {
    optimalSlices: number;
    recommendedSliceUsd: number;
    estimatedSavedUsd: number;
  };
  tradeFlow: TradeFlowSummary;
  tokenizedStocks: TokenizedStockRow[];
  provenance?: { sources: string[]; cached: boolean; ageSeconds: number };
  error?: string;
}

export function ExecutionTab() {
  const [selectedMint, setSelectedMint] = useState(PRESET_TOKENS[0].mint);
  const [selectedPool, setSelectedPool] = useState(PRESET_TOKENS[0].defaultPool);
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExecutionApiResponse | null>(null);

  const loadExecution = useCallback(async (signal?: AbortSignal) => {
    try {
      const qs = new URLSearchParams({
        mint: selectedMint,
        pool: selectedPool,
        direction,
      });
      const res = await fetch(`/api/execution?${qs.toString()}`, { signal });
      const json = (await res.json()) as ExecutionApiResponse;
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
      setError(null);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(e instanceof Error ? e.message : 'Execution audit failed');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedMint, selectedPool, direction]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      void loadExecution(controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [loadExecution]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Audit Asset:
          </span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => {
                setSelectedMint(t.mint);
                setSelectedPool(t.defaultPool);
              }}
              className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                selectedMint === t.mint
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#172033] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            {direction === 'buy' ? 'Direction: Buy with USDC' : 'Direction: Sell into USDC'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadExecution();
            }}
            disabled={loading}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? 'Auditing...' : 'Refresh Quotes'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SlippageCurveChart tiers={data.slippageCurve} />
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                    <Split className="h-3.5 w-3.5" />
                    Optimal TWAP Execution
                  </span>
                  <span className="font-mono-num text-xs text-slate-400">
                    Spot: {fmtPrice(data.referencePriceUsd)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">TWAP Split ($25K)</div>
                    <div className="mt-0.5 font-mono-num text-lg font-semibold text-emerald-400">
                      {data.twapRecommendation.optimalSlices}{' '}
                      {data.twapRecommendation.optimalSlices === 1 ? 'clip' : 'clips'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Est. Slippage Saved</div>
                    <div className="mt-0.5 font-mono-num text-lg font-semibold text-cyan-400">
                      {fmtUsd(data.twapRecommendation.estimatedSavedUsd)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left font-mono-num text-[11px]">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-1.5">Size</th>
                      <th className="py-1.5 text-right">Slip bps</th>
                      <th className="py-1.5 text-right">Cost $</th>
                      <th className="py-1.5 text-right font-sans">Route</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data.slippageCurve.map((t) => (
                      <tr key={t.orderUsd}>
                        <td className="py-1.5 text-slate-200">{fmtUsd(t.orderUsd, true)}</td>
                        <td
                          className={`py-1.5 text-right ${
                            t.slippageBps > 50
                              ? 'text-rose-400'
                              : t.slippageBps > 25
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {t.error ? 'ERR' : `${t.slippageBps.toFixed(1)}`}
                        </td>
                        <td className="py-1.5 text-right text-amber-300">
                          {t.error ? '—' : fmtUsd(t.hiddenCostUsd)}
                        </td>
                        <td className="py-1.5 text-right font-sans text-slate-400">
                          {t.routeLabels.slice(0, 2).join(', ') || 'Jupiter'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 300-Trade Live Microstructure Flow */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                Live {data.tradeFlow.totalTrades}-Trade Microstructure Flow ({data.poolName})
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: CoinGecko `/onchain/networks/solana/pools/{shortAddr(data.poolAddress)}/trades`
              </span>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-6">
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Order Flow Imbalance</div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-semibold ${
                    data.tradeFlow.orderFlowImbalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {(data.tradeFlow.orderFlowImbalance * 100).toFixed(1)}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  {data.tradeFlow.buyCount}B / {data.tradeFlow.sellCount}S
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Sample Volume</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                  {fmtUsd(data.tradeFlow.totalVolumeUsd, true)}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  Buy {fmtUsd(data.tradeFlow.buyVolumeUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">VWAP Spread</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-amber-400">
                  {data.tradeFlow.vwapSpreadBps.toFixed(1)} bps
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Buy vs Sell VWAP</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Median / P95 Print</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-slate-100">
                  {fmtUsd(data.tradeFlow.medianTradeUsd, true)}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">
                  P95 {fmtUsd(data.tradeFlow.p95TradeUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Whale Flow (&gt;$5K)</div>
                <div className="mt-0.5 font-mono-num text-base font-semibold text-cyan-400">
                  {data.tradeFlow.whaleSharePct.toFixed(1)}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Share of sampled vol</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Anomalous Prints</div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-semibold ${
                    data.tradeFlow.anomalousCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {data.tradeFlow.anomalousCount}
                </div>
                <div className="font-mono-num text-[10px] text-slate-500">Flagged by CoinGecko</div>
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto">
              <table className="w-full text-left font-mono-num text-[11px]">
                <thead className="sticky top-0 bg-[#111827] text-slate-400">
                  <tr className="border-b border-slate-800">
                    <th className="py-1.5 pr-3">Time UTC</th>
                    <th className="py-1.5 pr-3">Side</th>
                    <th className="py-1.5 pr-3 text-right">Notional</th>
                    <th className="py-1.5 pr-3 text-right">Fill Price</th>
                    <th className="py-1.5 text-right">Maker / Taker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.tradeFlow.recentPrints.slice(0, 15).map((p) => (
                    <tr key={p.txHash} className="hover:bg-slate-800/30">
                      <td className="py-1 pr-3 text-slate-400">
                        {p.timestamp.slice(11, 19)}
                      </td>
                      <td
                        className={`py-1 pr-3 font-semibold uppercase ${
                          p.kind === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {p.kind}
                      </td>
                      <td className="py-1 pr-3 text-right text-slate-200">
                        {fmtUsd(p.volumeUsd)}
                      </td>
                      <td className="py-1 pr-3 text-right text-slate-300">
                        {fmtPrice(p.priceUsd)}
                      </td>
                      <td className="py-1 text-right text-slate-500">{shortAddr(p.trader)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tokenized Stocks & RWA Board */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Building2 className="h-3.5 w-3.5 text-cyan-400" />
                Tokenized Stocks & RWA Liquidity Monitor (Cross-Checked on Solana)
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: CoinGecko `/coins/markets?category=tokenized-stock` + `/simple/token_price`
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Asset</th>
                    <th className="py-2 pr-3 text-right">Global Spot</th>
                    <th className="py-2 pr-3 text-right">Solana DEX Price</th>
                    <th className="py-2 pr-3 text-right">Premium / Disc</th>
                    <th className="py-2 pr-3 text-right">24h Change</th>
                    <th className="py-2 pr-3 text-right">Market Cap</th>
                    <th className="py-2 text-right">24h Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-num">
                  {data.tokenizedStocks.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-sans">
                        <span className="font-semibold text-slate-200">{row.symbol}</span>{' '}
                        <span className="text-[11px] text-slate-400">{row.name}</span>
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-200">
                        {fmtPrice(row.priceUsd)}
                      </td>
                      <td className="py-2 pr-3 text-right text-cyan-300">
                        {row.solanaOnchainPriceUsd ? fmtPrice(row.solanaOnchainPriceUsd) : '—'}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right ${
                          row.premiumBps === undefined
                            ? 'text-slate-500'
                            : Math.abs(row.premiumBps) > 40
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {row.premiumBps !== undefined ? `${row.premiumBps.toFixed(1)} bps` : 'Off-chain ref'}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right ${
                          row.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtPct(row.change24hPct)}
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-300">
                        {fmtUsd(row.marketCapUsd, true)}
                      </td>
                      <td className="py-2 text-right text-slate-300">
                        {fmtUsd(row.volume24hUsd, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
