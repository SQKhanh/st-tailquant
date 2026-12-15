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
  const [wallet1Override, setWallet1Override] = useState<{ base: string; value: string } | null>(null);
  const wallet1 = wallet1Override?.base === primaryAddress ? wallet1Override.value : primaryAddress;
  const setWallet1 = (value: string) => setWallet1Override({ base: primaryAddress, value });
  const [wallet2, setWallet2] = useState(PRESET_WALLETS[1].address);
  const [wallet3, setWallet3] = useState(PRESET_WALLETS[2].address);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rollup, setRollup] = useState<MultiWalletRollupResult | null>(null);

  const runRollup = async (listInput?: string[]) => {
    const raw = listInput ?? [wallet1, wallet2, wallet3];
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
    setRollup(null);
    onRollupLoaded?.(null);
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
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-tq-info" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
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
              const verified = PRESET_WALLETS.slice(0, 4).map((w) => w.address);
              const trio = verified.includes(primaryAddress)
                ? [primaryAddress, ...verified.filter((a) => a !== primaryAddress)].slice(0, 3)
                : verified.slice(0, 3);
              setWallet1(trio[0]);
              setWallet2(trio[1]);
              setWallet3(trio[2]);
              void runRollup(trio);
            }}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-semibold text-tq-info hover:border-tq-accent disabled:opacity-50 lg:min-h-0"
          >
            Merge 3 Verified Vaults
          </button>
          <button
            type="button"
            onClick={() => void runRollup()}
            disabled={loading}
            className="tq-btn-primary inline-flex min-h-[44px] items-center gap-1 rounded px-3 py-1 text-xs font-semibold lg:min-h-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {loading ? 'Consolidating...' : 'Consolidate 1–3 Wallets'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input
          type="text"
          value={wallet1}
          onChange={(e) => setWallet1(e.target.value)}
          placeholder="Wallet 1 (Base58)..."
          aria-label="Treasury rollup wallet 1"
          className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-pos placeholder:text-tq-muted sm:col-span-4 lg:min-h-0 lg:py-1.5"
        />
        <input
          type="text"
          value={wallet2}
          onChange={(e) => setWallet2(e.target.value)}
          placeholder="Wallet 2 (optional Base58)..."
          aria-label="Treasury rollup wallet 2"
          className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:col-span-4 lg:min-h-0 lg:py-1.5"
        />
        <input
          type="text"
          value={wallet3}
          onChange={(e) => setWallet3(e.target.value)}
          placeholder="Wallet 3 (optional Base58)..."
          aria-label="Treasury rollup wallet 3"
          className="min-h-[44px] w-full rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 tq-code text-xs text-tq-ink placeholder:text-tq-muted sm:col-span-4 lg:min-h-0 lg:py-1.5"
        />
      </div>

      {warning && (
        <div
          role="alert"
          className="mt-2 rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-1.5 text-[11px] text-tq-neg"
        >
          {warning}
        </div>
      )}

      {error && <div className="mt-3"><ErrorBanner message={error} onRetry={() => void runRollup()} /></div>}

      {rollup && (
        <div className="mt-3.5 space-y-3.5">
          <div className="grid grid-cols-2 divide-x divide-y divide-tq-border rounded border border-tq-border bg-tq-surface-alt tnum md:grid-cols-5 md:divide-y-0">
            <div className="p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Consolidated NAV</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-ink">
                {fmtUsd(rollup.consolidatedReport.totalValueUsd)}
              </div>
              <div className="text-[10px] text-tq-muted">{rollup.walletCount} wallets merged</div>
            </div>
            <div className="p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Consolidated Exit</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-pos">
                {fmtUsd(rollup.consolidatedReport.trueExitValueUsd)}
              </div>
              <div className="text-[10px] text-tq-warn">
                Haircut {fmtNegUsd(rollup.consolidatedReport.estimatedExitHaircutUsd)}
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Merged-Mint HHI</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-info">
                {Math.round(rollup.consolidatedReport.hhiIndex).toLocaleString()}
              </div>
              <div className="text-[10px] text-tq-muted">
                {rollup.consolidatedReport.concentrationRegime} (Δ {rollup.hhiConsolidationDelta >= 0 ? '+' : ''}
                {Math.round(rollup.hhiConsolidationDelta)})
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[11px] font-medium text-tq-muted">Combined Beta</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-ink">
                {rollup.consolidatedReport.portfolioBetaVsSol.toFixed(2)}x
              </div>
              <div className="text-[10px] text-tq-muted">SOL-benchmarked 30d OLS</div>
            </div>
            <div className="col-span-2 p-2.5 md:col-span-1">
              <div className="text-[11px] font-medium text-tq-muted">Severe Tail Stress</div>
              <div className="mt-0.5 text-sm font-semibold text-tq-neg">
                {rollup.stressScenarios[2]
                  ? fmtNegUsd(rollup.stressScenarios[2].drawdownVsExitUsd)
                  : '—'}
              </div>
              <div className="text-[10px] text-tq-muted">SOL -50% + 2x Freeze</div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-tq-border text-[11px] font-medium text-tq-muted">
                <tr>
                  <th className="py-1.5 pr-3">Signer Wallet</th>
                  <th className="py-1.5 pr-3 text-right">SOL</th>
                  <th className="py-1.5 pr-3 text-right">Paper NAV</th>
                  <th className="py-1.5 pr-3 text-right">True Exit</th>
                  <th className="py-1.5 pr-3 text-right">Share</th>
                  <th className="py-1.5 text-right">Single HHI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tq-border tnum text-[11px]">
                {rollup.walletBreakdown.map((wb) => (
                  <tr key={wb.address}>
                    <td className="py-1.5 pr-3 tq-code text-tq-info">{shortAddr(wb.address, 6, 6)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{wb.solBalance.toFixed(2)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-ink">{fmtUsd(wb.totalValueUsd)}</td>
                    <td className="py-1.5 pr-3 text-right text-tq-pos">{fmtUsd(wb.trueExitValueUsd)}</td>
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
