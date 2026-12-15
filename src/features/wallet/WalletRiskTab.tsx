'use client';

import React, { useCallback, useEffect, useState, useRef } from 'react';
import { Download, Link2, Unplug, Wallet } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import { SavedPresetsBar } from '@/components/ui/SavedPresetsBar';
import type { MultiWalletRollupResult } from '@/domain/portfolio/rollup';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import type {
  WalletHistoricalPnlSummary, WalletStressScenario,
} from '@/domain/portfolio/types';
import { readWallet, walletEvidence, type WalletObservation } from '@/domain/portfolio/coverage';
import { PRESET_WALLETS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import {
  downloadDeskAuditBundle,
  notifyDeskSynced,
  useDeskCommandListener,
} from '@/features/shared/deskCommands';
import {
  clearClientTabCache, readClientTabCache,
  safeFetchJson,
  writeClientTabCache,
} from '@/features/shared/fetchClient';
import { BlinkQuoteSimulator } from './BlinkQuoteSimulator';
import { MultiWalletRollupPanel } from './MultiWalletRollupPanel';
import { connectBrowserSolanaWallet, type ConnectedBrowserWallet } from './solanaWallet';
import { WalletExecutionForensicsPanel } from './WalletExecutionForensicsPanel';
import { WalletHoldingsSection } from './WalletHoldingsSection';
import { WalletOverviewSection } from './WalletOverviewSection';

interface WalletApiResponse extends WalletObservation {
  stale?: boolean;
  fetchedAt?: number;
  cached?: boolean;
  stressScenarios?: WalletStressScenario[];
  historicalPnl?: WalletHistoricalPnlSummary | null;
  error?: string;
}

export function WalletRiskTab({
  selectedWalletOverride,
  initialPermalink,
  isActive = true,
  onRouteDerisk,
}: {
  selectedWalletOverride?: string | null;
  initialPermalink?: TailQuantPermalinkState | null;
  isActive?: boolean;
  onRouteDerisk?: (mint: string, orderUsd: number) => void;
}) {
  const initialAddr =
    selectedWalletOverride && isValidBase58(selectedWalletOverride)
      ? selectedWalletOverride
      : initialPermalink?.tab === 'wallet' && initialPermalink.address
        ? initialPermalink.address
        : PRESET_WALLETS[0].address;
  const [address, setAddress] = useState(initialAddr);
  const [inputAddr, setInputAddr] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [connectedWallet, setConnectedWallet] = useState<ConnectedBrowserWallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scan, setData] = useState<(WalletApiResponse & { address: string }) | null>(null);
  const data = scan?.address === address && !loading ? scan : null;
  const evidence = walletEvidence(data?.report, data?.coverage);
  const request = useRef(0);
  const [rollupData, setRollupData] = useState<MultiWalletRollupResult | null>(null);
  const [refreshEpoch, setRefreshEpoch] = useState(0);

  const handleConnectWallet = async () => {
    setConnecting(true);
    setInputWarning(null);
    try {
      const wallet = await connectBrowserSolanaWallet();
      setConnectedWallet(wallet);
      setAddress(wallet.address);
      setInputAddr(wallet.address);
    } catch (e) {
      setInputWarning(e instanceof Error ? e.message : 'Unable to connect Solana browser wallet.');
    } finally {
      setConnecting(false);
    }
  };

  const scanWallet = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const id = ++request.current;
      setLoading(true);
      setError(null);
      try {
        const cacheKey = `wallet:v8:${address}`;
        if (!bypassCache) {
          const cached = readClientTabCache<WalletApiResponse>(cacheKey);
          if (cached && cached.fetchedAt && Date.now() >= cached.fetchedAt && Date.now() - cached.fetchedAt < 45_000) {
            setData({ ...cached, address });
            notifyDeskSynced();
            setLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<WalletApiResponse>(
          `/api/wallet?address=${encodeURIComponent(address)}`,
          { signal }
        );
        if (signal?.aborted || request.current !== id) return;
        if (json.report && json.report.address !== address) throw new Error('Wallet address mismatch');
        const observation = readWallet(json);
        const valid = observation.coverage.status === 'complete' || observation.coverage.status === 'empty';
        const next = valid ? { ...json, ...observation }
          : { ...observation, fetchedAt: json.fetchedAt, cached: json.cached, stale: json.stale };
        if (valid) writeClientTabCache(cacheKey, next);
        else clearClientTabCache(cacheKey);
        setData({ ...next, address });
        notifyDeskSynced();
      } catch (e) {
        if (!signal?.aborted && request.current === id) {
          clearClientTabCache(`wallet:v8:${address}`);
          setData(null);
          setError(e instanceof Error ? e.message : 'Wallet audit failed');
        }
      } finally {
        if (!signal?.aborted && request.current === id) setLoading(false);
      }
    },
    [address]
  );

  const exportWalletBundle = useCallback(() => {
    if (loading || (!data && !rollupData)) return;
    downloadDeskAuditBundle({
      desk: 'wallet',
      filenameSlug: address.slice(0, 8),
      permalinkState: { tab: 'wallet', address },
      inputs: { address, rollupAddresses: rollupData?.addresses ?? null },
      outputs: { singleWallet: data, multiWalletRollup: rollupData },
    });
  }, [address, data, loading, rollupData]);

  const retryAllPanels = useCallback(() => {
    setRefreshEpoch((e) => e + 1);
    void scanWallet(undefined, true);
  }, [scanWallet]);

  useDeskCommandListener('wallet', {
    onRefresh: retryAllPanels,
    onExport: exportWalletBundle,
  });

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
    <div className="space-y-2.5">
      <div className="rounded-md border border-tq-border bg-tq-surface p-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <select aria-label="Sample wallets" value={address} className="min-h-11 w-full min-w-0 rounded border border-tq-border bg-tq-surface-alt px-2 text-xs lg:hidden"
            onChange={e => { setInputWarning(null); setAddress(e.target.value); setInputAddr(e.target.value); }}>
            {!PRESET_WALLETS.some(w => w.address === address) && <option value={address}>Custom wallet</option>}
            {PRESET_WALLETS.map(w => <option key={w.address} value={w.address}>{w.label}</option>)}
          </select>
          <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
            <span className="mr-1 text-[11px] font-medium text-tq-muted">Sample Wallets:</span>
            {PRESET_WALLETS.map((w) => (
              <button
                key={w.address}
                type="button"
                onClick={() => {
                  setInputWarning(null);
                  setAddress(w.address);
                  setInputAddr(w.address);
                }}
                title={w.description}
                className={`min-h-[44px] rounded border px-2.5 py-1 text-xs font-medium lg:min-h-0 lg:py-0.5 ${
                  address === w.address
                    ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                    : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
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
              const nextAddr = inputAddr.trim();
              if (nextAddr === address) retryAllPanels();
              else setAddress(nextAddr);
            }}
            className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-full sm:flex-wrap sm:items-center lg:w-auto lg:flex-nowrap"
          >
            <input
              data-tq-focus-desk="wallet"
              type="text"
              value={inputAddr}
              onChange={(e) => setInputAddr(e.target.value)}
              placeholder="Paste Solana wallet..."
              aria-label="Solana wallet address"
              className="col-span-2 min-h-[44px] w-full min-w-0 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:min-w-[260px] sm:flex-1 lg:min-h-0 lg:w-64 lg:flex-initial lg:py-1.5"
            />
            <button
              type="submit"
              disabled={loading}
              className="tq-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold sm:w-auto lg:min-h-0"
            >
              <Wallet className="h-3.5 w-3.5" />
              {loading ? 'Scanning...' : 'Scan Wallet'}
            </button>
            {connectedWallet ? (
              <button
                type="button"
                onClick={() => {
                  void connectedWallet.disconnect();
                  setConnectedWallet(null);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded border border-tq-accent bg-tq-accent-soft px-2.5 py-1.5 text-xs font-semibold text-tq-accent hover:opacity-90 sm:w-auto lg:min-h-0"
              >
                <Unplug className="h-3.5 w-3.5" />
                {connectedWallet.walletName} Connected
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnectWallet()}
                disabled={connecting}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs font-medium text-tq-info hover:border-tq-accent disabled:opacity-50 sm:w-auto lg:min-h-0"
              >
                <Link2 className="h-3.5 w-3.5" />
                {connecting ? 'Connecting...' : 'Connect Wallet'}
              </button>
            )}
            <button
              type="button"
              disabled={loading || (!data && !rollupData)} onClick={exportWalletBundle}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 text-xs text-tq-ink hover:border-tq-accent sm:w-auto lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-tq-accent" />
              Export Bundle
            </button>
            <PermalinkButton state={{ tab: 'wallet', address }} syncUrl={Boolean(isActive)} />
          </form>
        </div>

        <SavedPresetsBar
          kind="wallet"
          currentValue={address}
          defaultLabel={PRESET_WALLETS.find((w) => w.address === address)?.label}
          onSelectValue={(val) => {
            setInputWarning(null);
            setAddress(val);
            setInputAddr(val);
          }}
        />

        {inputWarning && (
          <div
            role="alert"
            className="mt-2 rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-2 text-[11px] font-medium text-tq-neg"
          >
            {inputWarning}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={retryAllPanels} />}

      {data && !evidence.full && (
        <div role="status" className="rounded border border-tq-border bg-tq-surface p-3 text-xs">
          <strong>{evidence.label}: {evidence.amount}</strong>
          <p className="mt-1 text-tq-muted">{evidence.note}</p>
          {data.coverage.observed?.map(x => <p key={x.mint} className="mt-1 break-all tq-code">
            {x.amount} × {x.mint} · {x.priceUsd === null ? 'Unpriced or excluded' : '$' + x.priceUsd}
          </p>)}
        </div>
      )}
      {evidence.full && (
        <>
          <WalletOverviewSection
            report={evidence.full}
            stressScenarios={data?.stressScenarios || []}
            onRouteDerisk={onRouteDerisk}
          />
          <WalletHoldingsSection report={evidence.full} historicalPnl={data?.historicalPnl ?? null} />
        </>
      )}

      <MultiWalletRollupPanel primaryAddress={address} onRollupLoaded={setRollupData} />
      <WalletExecutionForensicsPanel address={address} refreshEpoch={refreshEpoch} />
      <BlinkQuoteSimulator walletAddress={address} connectedWallet={connectedWallet} />
    </div>
  );
}
