'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, TrendingUp } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { CashAndCarryRow, CashAndCarryScanResult } from '@/domain/execution/carry-scanner';
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { readClientTabCache, safeFetchJson, writeClientTabCache } from '@/features/shared/fetchClient';

interface CarryApiResponse {
  scan: CashAndCarryScanResult;
  cached?: boolean;
  error?: string;
}

const STATUS_BADGE: Record<CashAndCarryRow['status'], { label: string; cls: string }> = {
  POSITIVE_CARRY: { label: 'NET POSITIVE', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  SUB_FRICTION: { label: 'SUB-FRICTION', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  NEGATIVE_CARRY: { label: 'NEG FUNDING', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  NO_PERP: { label: 'NO PERP', cls: 'bg-slate-700/40 text-slate-300 border-slate-600/40' },
  UNROUTABLE: { label: 'UNROUTABLE', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
};

export function CashCarryScannerPanel({
  orderUsd,
  activeMint,
  refreshEpoch = 0,
  onSelectMint,
  onScanLoaded,
}: {
  orderUsd: number;
  activeMint: string;
  refreshEpoch?: number;
  onSelectMint?: (mint: string) => void;
  onScanLoaded?: (scan: CashAndCarryScanResult) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<CashAndCarryScanResult | null>(null);

  const loadCarry = useCallback(
    async (signal?: AbortSignal, forceBypassCache = false) => {
      setLoading(true);
      setError(null);
      try {
        const key = `carry:${orderUsd}`;
        if (!forceBypassCache) {
          const cached = readClientTabCache<CarryApiResponse>(key);
          if (cached?.scan) {
            setScan(cached.scan);
            onScanLoaded?.(cached.scan);
            setLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<CarryApiResponse>(
          `/api/execution/carry?sizeUsd=${orderUsd}&perpTakerBps=10`,
          { signal }
        );
        if (json.scan) {
          writeClientTabCache(key, json);
          setScan(json.scan);
          onScanLoaded?.(json.scan);
        }
      } catch (e) {
        if (!signal?.aborted) {
          setError(e instanceof Error ? e.message : 'Cash-and-Carry scan failed');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [orderUsd, onScanLoaded]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const force = refreshEpoch > 0;
    const t = setTimeout(() => {
      void loadCarry(ctrl.signal, force);
    }, 80);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadCarry, refreshEpoch]);

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-tq-ink">
              Cross-Venue Cash-and-Carry Net Yield Scanner
              <QuantTooltip
                label="Spot + 1x Short Perp Carry Net of Round-Trip Slippage"
                summary="Combines OI-weighted CoinGecko perpetual funding (Global + Binance Futures + Bybit + OKX Swap) minus live Jupiter v1 round-trip buy+sell slippage at chosen notional size and explicit perp taker fees (10 bps round-trip). Excludes tokenized equities."
                formula="NetCarry% = Funding_Ann% − (Spot_RT_bps + 10) / 100 · BreakEven_d = 365 × TotalFriction% / Funding_Ann%"
              />
            </h3>
            {scan && (
              <span className="rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 font-mono-num text-[10px] text-cyan-300">
                {scan.routableCount}/{scan.rows.length} Routable · {scan.positiveCount} Positive
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-tq-muted">
            Assumes <span className="font-mono-num text-tq-ink">10 bps</span> perp round-trip taker (5 bps × 2) + live Jupiter v1 entry/exit quotes at{' '}
            <span className="font-mono-num text-emerald-400">{fmtUsd(orderUsd, true)}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadCarry(undefined, true)}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs font-medium text-tq-ink hover:border-cyan-500/50 disabled:opacity-50 lg:min-h-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          Rescan Carry
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadCarry(undefined, true)} />}

      {scan && (
        <div className="max-h-80 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-tq-surface text-[11px] uppercase text-tq-muted">
              <tr className="border-b border-tq-border">
                <th className="py-2 pr-3">Asset / Perp</th>
                <th className="py-2 pr-3 text-right">Spot Ref</th>
                <th className="py-2 pr-3 text-right">Perp Funding (Ann.)</th>
                <th className="py-2 pr-3 text-right">Spot RT Slippage</th>
                <th className="py-2 pr-3 text-right">Net Carry (Ann.)</th>
                <th className="py-2 pr-3 text-right">Break-Even Days</th>
                <th className="py-2 text-right">Regime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {scan.rows.map((r) => {
                const badge = STATUS_BADGE[r.status];
                const isSelected = r.mint === activeMint;
                return (
                  <tr
                    key={r.mint}
                    onClick={() => r.status !== 'UNROUTABLE' && onSelectMint?.(r.mint)}
                    className={`transition-colors ${
                      r.status !== 'UNROUTABLE' ? 'cursor-pointer hover:bg-slate-800/40' : ''
                    } ${isSelected ? 'bg-emerald-500/10' : ''}`}
                  >
                    <td className="py-2 pr-3 font-sans">
                      <div className="flex items-center gap-1.5 font-semibold text-tq-ink">
                        <span>{r.symbol}</span>
                        {r.perpProxyNote && (
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-medium text-cyan-300">
                            {r.perpProxyNote}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-tq-muted">
                        {r.venueCount > 0 ? `${r.venueCount} venues · ${r.topVenue}` : '0 matching perp venues'}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-ink">
                      {r.spotPriceUsd > 0 ? fmtPrice(r.spotPriceUsd) : '—'}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right ${
                        r.annualizedFundingPct === null
                          ? 'text-tq-muted'
                          : r.annualizedFundingPct >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {r.annualizedFundingPct !== null
                        ? `${r.annualizedFundingPct >= 0 ? '+' : ''}${r.annualizedFundingPct.toFixed(2)}%`
                        : 'No Direct Perp'}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {r.status === 'UNROUTABLE' ? (
                        <span className="text-rose-400">UNROUTABLE</span>
                      ) : r.roundTripSlippageBps !== null ? (
                        <span className="text-amber-300">
                          {fmtNum(r.roundTripSlippageBps, 1)} bps ({fmtUsd(r.roundTripSlippageUsd ?? 0)})
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-semibold ${
                        r.netAnnualizedCarryPct === null
                          ? 'text-tq-muted'
                          : r.netAnnualizedCarryPct > 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {r.netAnnualizedCarryPct !== null
                        ? `${r.netAnnualizedCarryPct >= 0 ? '+' : ''}${r.netAnnualizedCarryPct.toFixed(2)}%`
                        : 'N/A'}
                    </td>
                    <td className="py-2 pr-3 text-right text-tq-ink">{r.breakEvenLabel}</td>
                    <td className="py-2 text-right font-sans">
                      <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
