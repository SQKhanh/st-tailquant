'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import type {
  WalletHistoricalPnlSummary,
  WalletRiskReport,
  WalletStressScenario,
} from '@/domain/portfolio/types';
import { PRESET_WALLETS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { BlinkQuoteSimulator } from './BlinkQuoteSimulator';
import { WalletHoldingsSection } from './WalletHoldingsSection';
import { WalletOverviewSection } from './WalletOverviewSection';

interface WalletApiResponse {
  report: WalletRiskReport;
  stressScenarios?: WalletStressScenario[];
  historicalPnl?: WalletHistoricalPnlSummary | null;
  error?: string;
}

export function WalletRiskTab({ selectedWalletOverride }: { selectedWalletOverride?: string | null }) {
  const initialAddr =
    selectedWalletOverride && isValidBase58(selectedWalletOverride)
      ? selectedWalletOverride
      : PRESET_WALLETS[0].address;
  const [address, setAddress] = useState(initialAddr);
  const [inputAddr, setInputAddr] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WalletApiResponse | null>(null);

  const scanWallet = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/wallet?address=${encodeURIComponent(address)}`, { signal });
        const json = (await res.json()) as WalletApiResponse;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
      } catch (e) {
        if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Wallet audit failed');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [address]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void scanWallet(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [scanWallet]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-tq-border bg-tq-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Sample Wallets:
            </span>
            {PRESET_WALLETS.map((w) => (
              <button
                key={w.address}
                type="button"
                onClick={() => {
                  setInputWarning(null);
                  setAddress(w.address);
                }}
                title={w.description}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                  address === w.address
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-tq-border bg-tq-surface-alt text-slate-400 hover:text-slate-200'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isValidBase58(inputAddr)) {
                setInputWarning('Invalid Solana base58 wallet address (must be 32–44 valid chars).');
                return;
              }
              setInputWarning(null);
              setAddress(inputAddr.trim());
            }}
            className="flex flex-wrap gap-1.5 sm:flex-nowrap"
          >
            <input
              type="text"
              value={inputAddr}
              onChange={(e) => setInputAddr(e.target.value)}
              placeholder="Paste any Solana wallet address..."
              className="w-full min-w-0 flex-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-slate-200 placeholder:text-slate-500 sm:w-64"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Wallet className="h-3.5 w-3.5" />
              {loading ? 'Scanning...' : 'Scan Wallet'}
            </button>
          </form>
        </div>

        {inputWarning && (
          <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-300">
            {inputWarning}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void scanWallet()} />}

      {data?.report && (
        <>
          <WalletOverviewSection report={data.report} stressScenarios={data.stressScenarios || []} />
          <WalletHoldingsSection report={data.report} historicalPnl={data.historicalPnl ?? null} />
        </>
      )}

      <BlinkQuoteSimulator walletAddress={address} />
    </div>
  );
}
