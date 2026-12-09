'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Flame,
  Play,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { QuantTooltip } from '@/components/QuantTooltip';
import { fmtNum, fmtPrice, fmtUsd, shortAddr } from '@/lib/format';
import { PRESET_TOKENS, PRESET_WALLETS } from '@/lib/presets';
import type {
  WalletHistoricalPnlSummary,
  WalletRiskReport,
  WalletStressScenario,
} from '@/lib/types';

interface WalletApiResponse {
  report: WalletRiskReport;
  historicalPnl?: WalletHistoricalPnlSummary | null;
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
  const [showUnpricedDust, setShowUnpricedDust] = useState(false);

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

  const scanWallet = useCallback(
    async (target: string, isActive: () => boolean = () => true) => {
      try {
        const res = await fetch(`/api/wallet?address=${encodeURIComponent(target)}`);
        const json = (await res.json()) as WalletApiResponse;
        if (!isActive()) return;
        if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
        setData(json);
        setError(null);
      } catch (e) {
        if (isActive()) {
          setData(null);
          setError(e instanceof Error ? e.message : 'Wallet scan failed');
        }
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    []
  );

  const loadBlink = useCallback(
    async (mint: string, isActive: () => boolean = () => true) => {
      try {
        const res = await fetch(`/api/actions/quote/${mint}`);
        const json = (await res.json()) as BlinkGetPayload;
        if (!isActive()) return;
        setBlinkPayload(json);
      } catch {
        if (isActive()) setBlinkPayload(null);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void scanWallet(address, () => active);
    }, 80);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [address, scanWallet]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      void loadBlink(blinkMint, () => active);
    }, 80);
    return () => {
      active = false;
      clearTimeout(t);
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
  const pricedHoldings = (report?.holdings || []).filter((h) => h.valueUsd > 0);
  const dustHoldings = (report?.holdings || []).filter((h) => h.valueUsd <= 0);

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
                setError(null);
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
            const trimmed = inputAddress.trim();
            if (!trimmed) return;
            if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
              setData(null);
              setError('Invalid Solana wallet address (expected 32-44 base58 characters)');
              return;
            }
            setError(null);
            setAddress(trimmed);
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

      {report && !error && (
        <>
          {Boolean(report.spoofFilteredCount && report.spoofFilteredCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <span>
                <strong>Anti-Spoof Quarantine:</strong> Excluded {report.spoofFilteredCount} zero-volume phantom airdrop(s) (
                {report.spoofFilteredTokens
                  ?.map((s) => `${s.symbol} ${shortAddr(s.mint)}: ${fmtUsd(s.phantomUsd, true)} phantom mark`)
                  .join(', ')}
                ) from NAV.
              </span>
              <span className="font-mono-num text-[11px] text-amber-300">
                &lt; $100 24h Market Vol
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="col-span-2 rounded-lg border border-slate-800 bg-[#111827] p-3 md:col-span-1">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>Paper vs Net Exit</span>
                <QuantTooltip
                  label="Paper Marks vs True Net Exit Value"
                  summary="Merges live Solana RPC balances + CoinGecko /wallets/balances (SOL always prioritized #1), subtracting constant-product pool exit impact from paper marks."
                  formula="True_Exit = ∑Value_i − Liquidity_Haircut"
                />
              </div>
              <div className="mt-1 truncate font-mono-num text-base font-semibold text-slate-100 lg:text-lg">
                {fmtUsd(report.totalValueUsd)}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Exit {fmtUsd(report.trueExitValueUsd, report.trueExitValueUsd >= 1_000_000)} ({report.solBalance > 0 ? `${fmtNum(report.solBalance, 2)} SOL` : `${report.pricedTokenCount} priced`}) · {report.totalTokenAccounts ?? report.pricedTokenCount} accts
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>HHI Concentration</span>
                <QuantTooltip
                  label="Herfindahl-Hirschman Index (HHI)"
                  summary="Measures portfolio concentration from 0 (diversified) to 10,000 (100% single asset)."
                  formula="HHI = ∑(w_i%)² | >2,500 Concentrated"
                />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono-num text-lg font-semibold text-slate-100">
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
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                <span>30d Portfolio Beta</span>
                <QuantTooltip
                  label="Empirical 30d OLS Beta vs SOL"
                  summary="Portfolio sensitivity to SOL moves computed from aligned 30-day CoinGecko daily OHLCV log returns."
                  formula="β_i = Cov(r_i, r_SOL) / Var(r_SOL); β_P = ∑w_i β_i"
                />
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
                {report.measuredBetaCoveragePct.toFixed(0)}% measured · {report.thinExitCount}{' '}
                thin-exit
              </div>
            </div>

            <div className="col-span-2 rounded-lg border border-slate-800 bg-[#111827] p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] uppercase tracking-wider text-slate-400">
                <span>Exposure Buckets</span>
                <span className="font-mono-num text-slate-300">
                  SOL {report.buckets.solPct.toFixed(1)}% · Stable{' '}
                  {report.buckets.stablePct.toFixed(1)}% · Tail{' '}
                  {report.buckets.longTailPct.toFixed(1)}%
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
            <div
              data-tour="wallet-stress"
              className="rounded-xl border border-slate-800 bg-[#111827] p-4"
            >
              <div className="mb-2 flex items-center gap-2">
                <Flame className="h-4 w-4 text-rose-400" />
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Beta-Scaled Portfolio Macro &amp; Liquidity Stress Tests
                  <QuantTooltip
                    label="Beta-Scaled Stress Tests"
                    summary="Applies SOL shock scaled by each token's measured 30-day Beta plus reserve-ratio exit haircut on illiquid positions; quote stablecoins remain 1:1 cash."
                    formula="Shock_i = clamp(β_i × SOL_Shock, −96%, +150%)"
                  />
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

          {/* CoinGecko Wallet Analyst Historical PnL & Attribution */}
          {data?.historicalPnl && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Historical Onchain Wallet PnL &amp; Token Attribution
                    <QuantTooltip
                      label="CoinGecko Wallet Analyst PnL"
                      summary="Direct realized and unrealized trade PnL attribution computed by CoinGecko Analyst across historical Solana swaps."
                      formula="Endpoint: /onchain/wallets/{address}/pnl?networks=solana"
                    />
                  </h3>
                  {data.historicalPnl.totalTokensTraded === 0 && (
                    <span className="rounded border border-slate-700 bg-[#0b101b] px-2 py-0.5 text-[10px] text-slate-400">
                      Program Authority / Zero Historical DEX Swaps
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400">
                  Source: CoinGecko Analyst <code className="text-slate-300">/onchain/wallets/&#123;addr&#125;/pnl</code>
                </span>
              </div>

              <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Realized PnL</div>
                  <div
                    className={`mt-0.5 font-mono-num text-base font-semibold ${
                      data.historicalPnl.totalRealizedPnlUsd >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {fmtUsd(data.historicalPnl.totalRealizedPnlUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Unrealized PnL</div>
                  <div
                    className={`mt-0.5 font-mono-num text-base font-semibold ${
                      data.historicalPnl.totalUnrealizedPnlUsd >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {fmtUsd(data.historicalPnl.totalUnrealizedPnlUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Lifetime Tokens Traded</div>
                  <div className="mt-0.5 font-mono-num text-base font-semibold text-cyan-300">
                    {data.historicalPnl.totalTokensTraded.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0b101b] p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Est. Exit Haircut</div>
                  <div className="mt-0.5 font-mono-num text-base font-semibold text-amber-400">
                    -{fmtUsd(report.estimatedExitHaircutUsd)}
                  </div>
                </div>
              </div>

              {data.historicalPnl.tokenStats.length > 0 && (
                <div className="max-h-44 overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#111827] text-[10px] uppercase text-slate-400">
                      <tr className="border-b border-slate-800">
                        <th className="py-1.5 pr-3">Token</th>
                        <th className="py-1.5 pr-3 text-right">Realized PnL</th>
                        <th className="py-1.5 pr-3 text-right">Unrealized</th>
                        <th className="py-1.5 pr-3 text-right">Avg Buy / Sell</th>
                        <th className="py-1.5 pr-3 text-right">Volume</th>
                        <th className="py-1.5 text-right">Swaps (B / S)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono-num text-[11px]">
                      {data.historicalPnl.tokenStats.map((ts) => (
                        <tr key={ts.address} className="hover:bg-slate-800/30">
                          <td className="py-1.5 pr-3 font-sans font-semibold text-slate-200">
                            {ts.symbol}
                          </td>
                          <td
                            className={`py-1.5 pr-3 text-right ${
                              ts.realizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {fmtUsd(ts.realizedPnlUsd)}
                          </td>
                          <td
                            className={`py-1.5 pr-3 text-right ${
                              (ts.unrealizedPnlUsd ?? 0) >= 0
                                ? 'text-slate-300'
                                : 'text-rose-400'
                            }`}
                          >
                            {ts.unrealizedPnlUsd !== null ? fmtUsd(ts.unrealizedPnlUsd) : '—'}
                          </td>
                          <td className="py-1.5 pr-3 text-right text-slate-300">
                            {ts.avgBuyPriceUsd ? fmtPrice(ts.avgBuyPriceUsd) : '—'} /{' '}
                            {ts.avgSellPriceUsd ? fmtPrice(ts.avgSellPriceUsd) : '—'}
                          </td>
                          <td className="py-1.5 pr-3 text-right text-slate-300">
                            {fmtUsd(ts.totalBuyUsd + ts.totalSellUsd, true)}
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

          {/* Holdings Table */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Onchain Holdings &amp; Liquidity Exit Risk ({shortAddr(report.address, 6, 6)})
                </h3>
                <span className="inline-flex items-center gap-1 rounded bg-slate-800/80 px-2 py-0.5 font-mono-num text-[10px] text-cyan-300">
                  * Empirical 30d OLS β (CoinGecko OHLCV)
                  <QuantTooltip
                    label="* Empirical 30d OLS Beta"
                    summary="Asterisk (*) indicates Beta was computed live from 30 daily CoinGecko OHLCV returns against SOL/USDC. Unstarred stables=0.00, SOL=1.00."
                  />
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Source: Solana Mainnet RPC + CoinGecko <code className="text-slate-300">/simple/token_price</code>
              </span>
            </div>

            <div className="max-h-72 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#111827] text-[11px] uppercase text-slate-400">
                  <tr className="border-b border-slate-800">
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
                        {fmtPrice(h.priceUsd)}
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
                        <span className="ml-0.5 text-[9px] text-cyan-400">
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

            {dustHoldings.length > 0 && (
              <div className="mt-3 border-t border-slate-800 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnpricedDust((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-200"
                >
                  {showUnpricedDust ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  {showUnpricedDust ? 'Hide' : 'Show'} {dustHoldings.length} unpriced dust / spam
                  token accounts ($0.00)
                </button>
                {showUnpricedDust && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {dustHoldings.map((d) => (
                      <span
                        key={d.mint}
                        className="rounded border border-slate-800 bg-[#0b101b] px-2 py-0.5 font-mono-num text-[10px] text-slate-500"
                      >
                        {d.symbol} ({shortAddr(d.mint)}) · {fmtNum(d.uiAmount, 2)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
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
