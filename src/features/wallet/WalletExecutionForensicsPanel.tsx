'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Microscope } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import type { WalletExecutionForensicsReport } from '@/domain/execution/forensics';
import { buildWalletForensicsCsv } from '@/domain/export/serializers';
import { fmtPrice, fmtUsd } from '@/domain/shared/format';
import { safeFetchJson } from '@/features/shared/fetchClient';

interface ForensicsApiResponse {
  report: WalletExecutionForensicsReport;
  cached?: boolean;
  error?: string;
}

function downloadCsvFile(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function WalletExecutionForensicsPanel({
  address,
  refreshEpoch = 0,
}: {
  address: string;
  refreshEpoch?: number;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<WalletExecutionForensicsReport | null>(null);

  const loadForensics = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await safeFetchJson<ForensicsApiResponse>(
          `/api/wallet/forensics?address=${encodeURIComponent(address)}`,
          { signal }
        );
        setReport(res.report);
      } catch (e) {
        if (!signal?.aborted) {
          setReport(null);
          setError(e instanceof Error ? e.message : 'Execution forensics load failed');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [address]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void loadForensics(ctrl.signal);
    }, 90);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadForensics, refreshEpoch]);

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Microscope className="h-4 w-4 text-cyan-400" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-tq-ink">
            Realized Execution-Quality Forensics (Historical Swaps vs CoinGecko 1m/1h Arrival)
            <QuantTooltip
              label="Implementation Shortfall on Real Wallet Swaps"
              summary="Audits recent DEX trades executed by this wallet from CoinGecko Analyst /wallets/{address}/trades against arrival-candle mid prices, highlighting worst fills and counterfactual 4×/10× TWAP savings."
              formula="IS_bps = ((Fill_vs_Arrival) / Arrival_Mid) × 10,000"
            />
          </h3>
        </div>
        {report && !report.hasNoSwaps && (
          <button
            type="button"
            onClick={() =>
              downloadCsvFile(
                `tailquant-forensics-${address.slice(0, 6)}.csv`,
                buildWalletForensicsCsv(report)
              )
            }
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-cyan-300 hover:border-cyan-500/50 lg:min-h-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Forensics CSV
          </button>
        )}
      </div>

      {loading && (
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-4 font-mono-num text-xs text-tq-muted">
          Auditing historical onchain DEX swaps against 1m/1h CoinGecko arrival candles...
        </div>
      )}

      {!loading && error && <ErrorBanner message={error} onRetry={() => void loadForensics()} />}

      {!loading && !error && report && report.hasNoSwaps && (
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt px-3.5 py-3 text-xs text-tq-muted">
          <strong className="text-tq-ink">No Indexed DEX Swap History:</strong> 0 recent DEX fills indexed for{' '}
          <code className="text-cyan-300">{address.slice(0, 8)}...</code> (custodial vault / program authority or inactive trader). Select{' '}
          <strong>Active Whale Trader ($5M PnL)</strong> above to inspect live shortfall forensics.
        </div>
      )}

      {!loading && !error && report && !report.hasNoSwaps && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 font-mono-num">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Realized DEX Volume</div>
              <div className="mt-0.5 text-base font-semibold text-tq-ink">
                {fmtUsd(report.totalRealizedVolumeUsd)}
              </div>
              <div className="text-[10px] text-tq-muted">
                {report.totalSwapCount} fills ({report.benchmarkedSwapCount} benchmarked)
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Hidden Shortfall</div>
              <div className={`mt-0.5 text-base font-semibold ${report.totalHiddenShortfallUsd > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {fmtUsd(report.totalHiddenShortfallUsd)}
              </div>
              <div className="text-[10px] text-tq-muted">
                Mean {report.meanShortfallBps.toFixed(1)} bps · Median {report.medianShortfallBps.toFixed(1)} bps
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Est. 4× TWAP Savings</div>
              <div className="mt-0.5 text-base font-semibold text-emerald-400">
                {fmtUsd(report.estimatedTwap4xSavingsUsd)}
              </div>
              <div className="text-[10px] text-tq-muted">
                10× Split: {fmtUsd(report.estimatedTwap10xSavingsUsd)}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">OHLCV Audit Share</div>
              <div className="mt-0.5 text-base font-semibold text-cyan-300">
                {report.totalRealizedVolumeUsd > 0
                  ? `${((report.benchmarkedVolumeUsd / report.totalRealizedVolumeUsd) * 100).toFixed(0)}%`
                  : '0%'}
              </div>
              <div className="text-[10px] text-tq-muted">
                {report.anomalousSkippedCount} anomalous skipped
              </div>
            </div>
          </div>

          {report.worstFills.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-tq-muted">
                Worst 5 Executed Fills (Ranked by Hidden Shortfall $)
              </div>
              <table className="w-full text-left font-mono-num text-xs">
                <thead className="border-b border-tq-border text-[10px] uppercase text-tq-muted">
                  <tr>
                    <th className="py-1.5 pr-2">Timestamp</th>
                    <th className="py-1.5 pr-2">Pool / DEX</th>
                    <th className="py-1.5 pr-2">Side</th>
                    <th className="py-1.5 pr-2 text-right">Size ($)</th>
                    <th className="py-1.5 pr-2 text-right">Fill vs Arrival</th>
                    <th className="py-1.5 pr-2 text-right">Shortfall</th>
                    <th className="py-1.5 text-right">4× TWAP Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tq-border/60">
                  {report.worstFills.map((f) => (
                    <tr key={`${f.txHash}-${f.poolAddress}`}>
                      <td className="py-1.5 pr-2 text-[11px] text-tq-muted">
                        {f.timestampIso.slice(5, 19).replace('T', ' ')}
                      </td>
                      <td className="py-1.5 pr-2 font-sans text-tq-ink">
                        <span className="font-semibold">{f.poolName}</span>{' '}
                        <span className="text-[10px] uppercase text-cyan-300">{f.poolDex}</span>
                      </td>
                      <td className={`py-1.5 pr-2 uppercase ${f.kind === 'buy' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {f.kind}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">{fmtUsd(f.volumeUsd)}</td>
                      <td className="py-1.5 pr-2 text-right text-tq-muted">
                        {fmtPrice(f.fillPriceUsd)} / {fmtPrice(f.benchmarkPriceUsd)}
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-semibold ${f.shortfallBps > 15 ? 'text-rose-400' : 'text-amber-300'}`}>
                        {f.shortfallBps.toFixed(1)} bps ({fmtUsd(f.shortfallUsd)})
                      </td>
                      <td className="py-1.5 text-right text-emerald-400">
                        {fmtUsd(f.estimatedSaved4xUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {report.byVenue.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-tq-muted">
                Execution Cost Breakdown by DEX Venue
              </div>
              <table className="w-full text-left font-mono-num text-xs">
                <thead className="border-b border-tq-border text-[10px] uppercase text-tq-muted">
                  <tr>
                    <th className="py-1.5 pr-2">DEX Venue</th>
                    <th className="py-1.5 pr-2 text-right">Swaps</th>
                    <th className="py-1.5 pr-2 text-right">Volume ($)</th>
                    <th className="py-1.5 pr-2 text-right">Avg Shortfall</th>
                    <th className="py-1.5 text-right">Est. 10× TWAP Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tq-border/60">
                  {report.byVenue.map((v) => (
                    <tr key={v.poolDex}>
                      <td className="py-1.5 pr-2 font-sans font-semibold uppercase text-tq-ink">{v.poolDex}</td>
                      <td className="py-1.5 pr-2 text-right text-tq-muted">{v.swapCount}</td>
                      <td className="py-1.5 pr-2 text-right text-tq-ink">{fmtUsd(v.volumeUsd)}</td>
                      <td className="py-1.5 pr-2 text-right text-amber-300">
                        {v.avgShortfallBps.toFixed(1)} bps ({fmtUsd(v.shortfallUsd)})
                      </td>
                      <td className="py-1.5 text-right text-emerald-400">{fmtUsd(v.estimatedSaved10xUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
