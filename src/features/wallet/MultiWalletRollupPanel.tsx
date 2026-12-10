'use client';

import React, { useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import {
  normalizeRollupAddresses,
  type MultiWalletRollupResult,
} from '@/domain/portfolio/rollup';
import { fmtNegUsd, fmtUsd, shortAddr } from '@/domain/shared/format';
import { PRESET_WALLETS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { safeFetchJson } from '@/features/shared/fetchClient';
import { CustomStressPanel } from './CustomStressPanel';

export function MultiWalletRollupPanel({
  primaryAddress,
  onRollupLoaded,
}: {
  primaryAddress: string;
  onRollupLoaded?: (res: MultiWalletRollupResult | null) => void;
}) {
  const [wallet2, setWallet2] = useState(PRESET_WALLETS[2].address);
  const [wallet3, setWallet3] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rollup, setRollup] = useState<MultiWalletRollupResult | null>(null);

  const runRollup = async (listInput?: string[]) => {
    const raw = listInput ?? [primaryAddress, wallet2, wallet3];
    const invalid = raw.find((s) => s.trim().length > 0 && !isValidBase58(s.trim()));
    if (invalid) {
      setWarning(`Invalid Solana Base58 address ignored: "${invalid.slice(0, 14)}..."`);
      return;
    }
    const clean = normalizeRollupAddresses(raw, 3);
    if (clean.length === 0) {
      setWarning('Provide at least 1 valid Solana Base58 wallet address.');
      return;
    }

    setWarning(null);
    setLoading(true);
    setError(null);
    try {
      const json = await safeFetchJson<MultiWalletRollupResult>(
        `/api/wallet/rollup?addresses=${encodeURIComponent(clean.join(','))}`
      );
      setRollup(json);
      onRollupLoaded?.(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Multi-wallet rollup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-cyan-400" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-tq-ink">
            Multi-Wallet DAO Treasury Rollup (1–3 Wallets · Merged-Mint HHI)
            <QuantTooltip
              label="Mint-Level Treasury Consolidation"
              summary="Aggregates balances per distinct SPL token mint across up to 3 deduplicated Solana wallets BEFORE computing HHI and pool exit haircuts — exposing hidden correlated whale concentration across separate signer wallets."
            />
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const candidates = [
                PRESET_WALLETS[2].address,
                PRESET_WALLETS[1].address,
                PRESET_WALLETS[0].address,
                PRESET_WALLETS[4].address,
                PRESET_WALLETS[5].address,
              ].filter((a) => a !== primaryAddress);
              const w2 = candidates[0] || PRESET_WALLETS[2].address;
              const w3 = candidates[1] || PRESET_WALLETS[1].address;
              setWallet2(w2);
              setWallet3(w3);
              void runRollup([primaryAddress, w2, w3]);
            }}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50 lg:min-h-0"
          >
            Merge Active + Orca + Whale
          </button>
          <button
            type="button"
            onClick={() => void runRollup()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 lg:min-h-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {loading ? 'Consolidating...' : 'Consolidate 1–3 Wallets'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-2 text-[11px]">
          <div className="text-[10px] uppercase text-tq-muted">Wallet 1 (Primary)</div>
          <div className="truncate font-mono-num text-emerald-400">{primaryAddress}</div>
        </div>
        <input
          type="text"
          value={wallet2}
          onChange={(e) => setWallet2(e.target.value)}
          placeholder="Wallet 2 (optional Base58)..."
          aria-label="Treasury rollup wallet 2"
          className="min-h-[44px] w-full rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0"
        />
        <input
          type="text"
          value={wallet3}
          onChange={(e) => setWallet3(e.target.value)}
          placeholder="Wallet 3 (optional Base58)..."
          aria-label="Treasury rollup wallet 3"
          className="min-h-[44px] w-full rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1.5 font-mono-num text-xs text-tq-ink placeholder:text-tq-muted lg:min-h-0"
        />
      </div>

      {warning && (
        <div role="alert" className="mt-2 rounded border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-[11px] text-rose-300">
          {warning}
        </div>
      )}

      {error && <div className="mt-3"><ErrorBanner message={error} onRetry={() => void runRollup()} /></div>}

      {rollup && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 font-mono-num md:grid-cols-5">
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Consolidated NAV</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-ink">
                {fmtUsd(rollup.consolidatedReport.totalValueUsd)}
              </div>
              <div className="text-[10px] text-tq-muted">{rollup.walletCount} wallets merged</div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Consolidated Exit</div>
              <div className="mt-0.5 text-sm font-semibold text-emerald-400">
                {fmtUsd(rollup.consolidatedReport.trueExitValueUsd)}
              </div>
              <div className="text-[10px] text-amber-300">
                Haircut {fmtNegUsd(rollup.consolidatedReport.estimatedExitHaircutUsd)}
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Merged-Mint HHI</div>
              <div className="mt-0.5 text-sm font-semibold text-cyan-300">
                {Math.round(rollup.consolidatedReport.hhiIndex).toLocaleString()}
              </div>
              <div className="text-[10px] text-tq-muted">
                {rollup.consolidatedReport.concentrationRegime} (Δ {rollup.hhiConsolidationDelta >= 0 ? '+' : ''}
                {Math.round(rollup.hhiConsolidationDelta)})
              </div>
            </div>
            <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-2.5">
              <div className="text-[10px] uppercase text-tq-muted">Combined Beta</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-ink">
                {rollup.consolidatedReport.portfolioBetaVsSol.toFixed(2)}x
              </div>
              <div className="text-[10px] text-tq-muted">SOL-benchmarked 30d OLS</div>
            </div>
            <div className="col-span-2 rounded-lg border border-tq-border bg-tq-surface-alt p-2.5 md:col-span-1">
              <div className="text-[10px] uppercase text-tq-muted">Severe Tail Stress</div>
              <div className="mt-0.5 text-sm font-semibold text-rose-400">
                {rollup.stressScenarios[2]
                  ? fmtNegUsd(rollup.stressScenarios[2].drawdownVsExitUsd)
                  : '—'}
              </div>
              <div className="text-[10px] text-tq-muted">SOL -50% + 2x Freeze</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase text-tq-muted">
                <tr className="border-b border-tq-border">
                  <th className="py-1.5 pr-3">Signer Wallet</th>
                  <th className="py-1.5 pr-3 text-right">SOL</th>
                  <th className="py-1.5 pr-3 text-right">Paper NAV</th>
                  <th className="py-1.5 pr-3 text-right">True Exit</th>
                  <th className="py-1.5 pr-3 text-right">Share</th>
                  <th className="py-1.5 text-right">Single HHI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono-num text-[11px]">
                {rollup.walletBreakdown.map((wb) => (
                  <tr key={wb.address}>
                    <td className="py-1.5 pr-3 text-cyan-300">{shortAddr(wb.address, 6, 6)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{wb.solBalance.toFixed(2)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtUsd(wb.totalValueUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-emerald-400">{fmtUsd(wb.trueExitValueUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-muted">{wb.shareOfCombinedPct.toFixed(1)}%</td>
                    <td className="py-1.5 text-right text-tq-ink">{Math.round(wb.hhiIndex).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <CustomStressPanel
            report={rollup.consolidatedReport}
            title="Consolidated Treasury Custom Stress Simulator"
          />
        </div>
      )}
    </div>
  );
}
