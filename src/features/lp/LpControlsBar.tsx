'use client';

import React, { useState } from 'react';
import { Calculator, Download } from 'lucide-react';
import { PermalinkButton } from '@/components/ui/PermalinkButton';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';

export function LpControlsBar({
  mint,
  setMint,
  loading,
  onRefresh,
  canExport,
  onExportBundle,
  permalinkState,
  isActive,
}: {
  mint: string;
  setMint: (m: string) => void;
  loading: boolean;
  onRefresh: () => void;
  canExport: boolean;
  onExportBundle?: () => void;
  permalinkState?: TailQuantPermalinkState;
  isActive?: boolean;
}) {
  const [customMint, setCustomMint] = useState('');
  const [mintWarning, setMintWarning] = useState<string | null>(null);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 hidden min-[370px]:inline text-[11px] font-medium text-tq-muted">Token:</span>
          {PRESET_TOKENS.map((t) => (
            <button
              key={t.mint}
              aria-pressed={mint === t.mint}
              type="button"
              onClick={() => {
                setMintWarning(null);
                setCustomMint(t.mint);
                if (mint === t.mint) onRefresh();
                else setMint(t.mint);
              }}
              className={`min-h-[44px] rounded border px-1.5 py-0.5 text-xs font-medium min-[370px]:px-2 lg:min-h-0 ${
                mint === t.mint
                  ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
                  : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
              }`}
            >
              {t.symbol}
            </button>
          ))}
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 xl:w-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isValidBase58(customMint)) {
                setMintWarning('Invalid mint. Paste a 32-byte Solana token address in Base58.');
                return;
              }
              setMintWarning(null);
              setCustomMint(customMint.trim());
              if (customMint.trim() === mint) onRefresh();
              else setMint(customMint.trim());
            }}
            className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 md:w-[340px]"
          >
            <input
              data-tq-focus-desk="lp"
              type="text"
              value={customMint}
              aria-label="Solana token mint"
              aria-invalid={Boolean(mintWarning)}
              aria-describedby={mintWarning ? 'mint-warning' : undefined}
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => { setCustomMint(e.target.value); setMintWarning(null); }}
              placeholder="SPL mint address"
              className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 tq-code text-base text-tq-ink placeholder:text-tq-muted sm:text-xs lg:min-h-0"
            />
            <button
              type="submit"
              className="min-h-[44px] shrink-0 rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs font-semibold text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0"
            >
              Load Mint
            </button>
          </form>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="tq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded px-3 py-1 text-xs font-semibold lg:min-h-0"
          >
            <Calculator className="h-3.5 w-3.5" />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>

          {onExportBundle && (
            <button
              type="button"
              disabled={loading || !canExport} onClick={onExportBundle}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-tq-accent" />
              Export
            </button>
          )}
          {permalinkState && <PermalinkButton state={permalinkState} syncUrl={Boolean(isActive)} />}
        </div>
      </div>

      {mintWarning && (
        <div
          id="mint-warning" role="alert"
          className="rounded border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface-alt px-3 py-1.5 text-[11px] font-medium text-tq-neg"
        >
          {mintWarning}
        </div>
      )}
    </div>
  );
}
