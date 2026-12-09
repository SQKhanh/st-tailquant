'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Flame,
  Play,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { fmtNum, fmtPrice, fmtUsd, shortAddr } from '@/lib/format';
import { PRESET_TOKENS, PRESET_WALLETS } from '@/lib/presets';
import type { WalletRiskReport, WalletStressScenario } from '@/lib/types';

interface WalletApiResponse {
  report: WalletRiskReport;
  stressScenarios?: WalletStressScenario[];
  provenance?: { sources: string[]; cached: boolean; ageSeconds: number };
  error?: string;
}

interface BlinkGetPayload {
  type?: string;
  icon?: string;
  title?: string;
  description?: string;
  label?: string;
  links?: {
    actions?: Array<{ label: string; href: string }>;
  };
}

interface BlinkPostResult {
  type?: string;
  message?: string;
  transaction?: string;
}

export function WalletRiskTab({
  selectedWalletOverride,
}: {
  selectedWalletOverride?: string | null;
}) {
  const [address, setAddress] = useState(selectedWalletOverride || PRESET_WALLETS[0].address);
  const [inputAddress, setInputAddress] = useState(
    selectedWalletOverride || PRESET_WALLETS[0].address
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WalletApiResponse | null>(null);

  // Solana Action / Blink live preview + dry-run state
  const [blinkMint, setBlinkMint] = useState(PRESET_TOKENS[0].mint);
  const [blinkPayload, setBlinkPayload] = useState<BlinkGetPayload | null>(null);
  const [blinkAmountUsd, setBlinkAmountUsd] = useState<number>(250);
  const [blinkDryRun, setBlinkDryRun] = useState<BlinkPostResult | null>(null);
  const [dryRunning, setDryRunning] = useState(false);
  const [copiedBlink, setCopiedBlink] = useState(false);

  useEffect(() => {
    if (selectedWalletOverride) {
      const t = setTimeout(() => {
        setAddress(selectedWalletOverride);
        setInputAddress(selectedWalletOverride);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [selectedWalletOverride]);

  const scanWallet = useCallback(async (target: string, signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/wallet?address=${encodeURIComponent(target)}`, { signal });
      const json = (await res.json()) as WalletApiResponse;
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
      setError(null);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(e instanceof Error ? e.message : 'Wallet scan failed');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBlink = useCallback(async (mint: string, signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/actions/quote/${mint}`, { signal });
      const json = (await res.json()) as BlinkGetPayload;
      setBlinkPayload(json);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setBlinkPayload(null);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      void scanWallet(address, controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [address, scanWallet]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      void loadBlink(blinkMint, controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [blinkMint, loadBlink]);

  const runBlinkPostDryRun = async (amountUsd: number) => {
    setDryRunning(true);
    setBlinkDryRun(null);
    try {
      const res = await fetch(`/api/actions/quote/${blinkMint}?amountUsd=${amountUsd}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: address }),
      });
      const json = (await res.json()) as BlinkPostResult;
      setBlinkDryRun(json);
    } catch (e) {
      setBlinkDryRun({
        type: 'error',
        message: e instanceof Error ? e.message : 'Dry-run failed',
      });
    } finally {
      setDryRunning(false);
    }
  };

  const report = data?.report;

  const regimeColor =
    report?.concentrationRegime === 'CRITICAL'
      ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
      : report?.concentrationRegime === 'CONCENTRATED'
        ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
        : report?.concentrationRegime === 'MODERATE'
          ? 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10'
          : 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';

  const copyBlinkUrl = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const actionUrl = `${origin}/api/actions/quote/${blinkMint}`;
    void navigator.clipboard?.writeText(actionUrl);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Wallet Controls & 1-Click Presets */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            1-Click Solana Wallets:
          </span>
          {PRESET_WALLETS.map((w) => (
            <button
              key={w.address}
              type="button"
              onClick={() => {
                setInputAddress(w.address);
                setAddress(w.address);
              }}
              title={w.description}
              className={`rounded border px-2.5 py-1 text-xs transition ${
                address === w.address
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0b101b] text-slate-400 hover:text-slate-200'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (inputAddress.trim()) setAddress(inputAddress.trim());
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={inputAddress}
            onChange={(e) => setInputAddress(e.target.value)}
            placeholder="Enter any Solana mainnet wallet address..."
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-[#0b101b] px-3 py-1.5 font-mono-num text-xs text-slate-200"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Wallet className="h-3.5 w-3.5" />
            {loading ? 'Scanning RPC...' : 'Scan Onchain Risk'}
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Priced Portfolio USD
              </div>
              <div className="mt-1 font-mono-num text-lg font-semibold text-slate-100">
                {fmtUsd(report.totalValueUsd)}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {fmtNum(report.solBalance, 2)} SOL · {report.pricedTokenCount} priced assets
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                HHI Concentration Index
              </div>
              <div className="mt-1 flex items-center gap-2 font-mono-num text-lg font-semibold text-slate-100">
                {fmtNum(report.hhiIndex, 0)}
                <span className={`rounded border px-1.5 py-0.5 text-[10px] ${regimeColor}`}>
                  {report.concentrationRegime}
                </span>
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Scale 0 (flat) – 10,000 (1 asset)
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                30d Portfolio Beta vs SOL
              </div>
              <div
                className={`mt-1 font-mono-num text-lg font-semibold ${
                  report.portfolioBetaVsSol >= 1.2
                    ? 'text-rose-400'
                    : report.portfolioBetaVsSol >= 0.6
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {report.portfolioBetaVsSol.toFixed(2)}x
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {report.measuredBetaCoveragePct.toFixed(0)}% measured · {report.thinExitCount} thin-exit
              </div>
            </div>

            <div className="col-span-2 rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Exposure Buckets</span>
                <span className="font-mono-num text-slate-300">
                  SOL {report.buckets.solPct.toFixed(1)}% · Stable {report.buckets.stablePct.toFixed(1)}% ·
                  Long-Tail {report.buckets.longTailPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  style={{ width: `${report.buckets.solPct}%` }}
                  className="bg-emerald-400"
                  title={`SOL/LST ${report.buckets.solPct.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${report.buckets.stablePct}%` }}
                  className="bg-cyan-400"
                  title={`Stablecoins ${report.buckets.stablePct.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${report.buckets.rwaPct}%` }}
                  className="bg-indigo-400"
                  title={`RWA ${report.buckets.rwaPct.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${report.buckets.longTailPct}%` }}
                  className="bg-amber-400"
                  title={`Long-Tail ${report.buckets.longTailPct.toFixed(1)}%`}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-3 text-[10px] text-slate-400">
                <span className="text-emerald-400">■ SOL/LST</span>
                <span className="text-cyan-400">■ Stablecoins</span>
                <span className="text-indigo-400">■ RWA</span>
                <span className="text-amber-400">■ Long-Tail</span>
              </div>
            </div>
          </div>

          {/* Portfolio Macro & Liquidity Stress Test Matrix */}
          {data?.stressScenarios && data.stressScenarios.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="mb-2 flex items-center gap-2">
                <Flame className="h-4 w-4 text-rose-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Portfolio Macro &amp; Liquidity Stress Tests (Holdings Weighted)
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {data.stressScenarios.map((sc) => (
                  <div key={sc.id} className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
                    <div className="text-xs font-semibold text-slate-200">{sc.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{sc.description}</div>
                    <div className="mt-2 flex items-baseline justify-between font-mono-num">
                      <span className="text-sm font-semibold text-rose-400">
                        -{fmtUsd(sc.drawdownUsd)} (-{sc.drawdownPct.toFixed(1)}%)
                      </span>
                      <span className="text-[11px] text-slate-300">
                        Post: {fmtUsd(sc.postShockUsd)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Holdings Table */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Onchain Holdings &amp; Liquidity Exit Risk ({shortAddr(report.address, 6, 6)})
              </h3>
              <span className="text-[11px] text-slate-400">
                Source: Solana Mainnet RPC + CoinGecko `/simple/token_price`
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#111827] text-[11px] uppercase text-slate-400">
                  <tr className="border-b border-slate-800">
                    <th className="py-2 pr-3">Token</th>
                    <th className="py-2 pr-3">Bucket</th>
                    <th className="py-2 pr-3 text-right">Balance</th>
                    <th className="py-2 pr-3 text-right">Price</th>
                    <th className="py-2 pr-3 text-right">Value USD</th>
                    <th className="py-2 pr-3 text-right">Weight</th>
                    <th className="py-2 pr-3 text-right">β (30d)</th>
                    <th className="py-2 pr-3 text-right">Exit / TVL</th>
                    <th className="py-2 text-right">Authority / Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono-num">
                  {report.holdings.slice(0, 25).map((h) => (
                    <tr key={h.mint} className="hover:bg-slate-800/30">
                      <td className="py-1.5 pr-3 font-sans">
                        <div className="font-semibold text-slate-200">{h.symbol}</div>
                        <div className="font-mono-num text-[10px] text-slate-500">
                          {shortAddr(h.mint)}
                        </div>
                      </td>
                      <td className="py-1.5 pr-3 font-sans text-[11px] text-slate-300">
                        {h.bucket}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {fmtNum(h.uiAmount, h.uiAmount > 100 ? 1 : 4)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {h.priceUsd > 0 ? fmtPrice(h.priceUsd) : 'Unpriced'}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-100">
                        {fmtUsd(h.valueUsd)}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-slate-300">
                        {h.weightPct.toFixed(1)}%
                      </td>
                      <td
                        title={`Beta source: ${h.betaSource}`}
                        className={`py-1.5 pr-3 text-right ${
                          h.betaSource === '30d_ohlcv'
                            ? 'text-cyan-300'
                            : h.betaVsSol === 0
                              ? 'text-slate-500'
                              : 'text-slate-300'
                        }`}
                      >
                        {h.betaVsSol.toFixed(2)}
                        <span className="ml-0.5 text-[9px] text-slate-500">
                          {h.betaSource === '30d_ohlcv' ? '*' : ''}
                        </span>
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
          </div>
        </>
      )}

      {/* Interactive Solana Actions / Blinks v2.1.3 Inspector & Dry-Run Builder */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Solana Actions / Blinks v2.1.3 Interactive Simulator &amp; Swap Builder
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={blinkMint}
              onChange={(e) => setBlinkMint(e.target.value)}
              className="rounded border border-slate-700 bg-[#0b101b] px-2 py-1 text-xs text-slate-200"
            >
              {PRESET_TOKENS.map((t) => (
                <option key={t.mint} value={t.mint}>
                  {t.symbol} Blink ({shortAddr(t.mint)})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={copyBlinkUrl}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#172033] px-2.5 py-1 text-xs text-slate-200 hover:border-emerald-500/50"
            >
              <Copy className="h-3 w-3" />
              {copiedBlink ? 'Copied!' : 'Copy Blink URL'}
            </button>
            <a
              href="/actions.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#172033] px-2.5 py-1 text-xs text-cyan-300 hover:border-cyan-500/50"
            >
              /actions.json <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Visual Blink Action Card */}
          <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Rendered Blink Action Card (GET)
            </div>
            <div className="mt-2 text-sm font-semibold text-white">
              {blinkPayload?.title || 'Loading Blink metadata...'}
            </div>
            <div className="mt-1 font-mono-num text-xs text-slate-300">
              {blinkPayload?.description || 'Fetching live CoinGecko spot & Jupiter slippage...'}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runBlinkPostDryRun(100)}
                disabled={dryRunning}
                className="rounded-md bg-[#172033] px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/20 disabled:opacity-50"
              >
                Dry-Run $100 Swap Tx
              </button>
              <button
                type="button"
                onClick={() => void runBlinkPostDryRun(1000)}
                disabled={dryRunning}
                className="rounded-md bg-[#172033] px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/40 hover:bg-cyan-500/20 disabled:opacity-50"
              >
                Dry-Run $1,000 Swap Tx
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={250000}
                  value={blinkAmountUsd}
                  onChange={(e) => setBlinkAmountUsd(Number(e.target.value) || 250)}
                  className="w-20 rounded border border-slate-700 bg-[#090d16] px-2 py-1 font-mono-num text-xs text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => void runBlinkPostDryRun(blinkAmountUsd)}
                  disabled={dryRunning}
                  className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  Build Tx
                </button>
              </div>
            </div>

            {blinkDryRun && (
              <div className="mt-3 rounded border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
                <div className="font-semibold text-emerald-300">
                  POST Response ({blinkDryRun.type}): {blinkDryRun.message}
                </div>
                {blinkDryRun.transaction && (
                  <div className="mt-1 truncate font-mono-num text-[10px] text-slate-300">
                    Base64 Swap Tx ({blinkDryRun.transaction.length} chars):{' '}
                    {blinkDryRun.transaction.slice(0, 72)}...
                  </div>
                )}
              </div>
            )}
          </div>

          <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-[#090d16] p-3 font-mono-num text-[11px] text-emerald-300">
            {blinkPayload ? JSON.stringify(blinkPayload, null, 2) : 'Loading Solana Blink payload...'}
          </pre>
        </div>
      </div>
    </div>
  );
}
