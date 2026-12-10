'use client';

import React from 'react';
import { Users } from 'lucide-react';
import { fmtUsd, shortAddr } from '@/domain/shared/format';
import type { WhaleHolderSummary } from '@/domain/shared/types';

export function LpWhaleHoldersSection({
  whaleHolders,
  onScanHolderWallet,
}: {
  whaleHolders: WhaleHolderSummary | null;
  onScanHolderWallet?: (address: string) => void;
}) {
  if (!whaleHolders || whaleHolders.holders.length === 0) return null;

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
        <Users className="h-3.5 w-3.5 text-amber-400" />
        Top Whale Supply Concentration (Click Any Holder to Scan Wallet Risk)
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {whaleHolders.holders.slice(0, 5).map((h) => (
          <button
            key={h.address}
            type="button"
            onClick={() => onScanHolderWallet?.(h.address)}
            className="min-h-[44px] rounded-lg border border-tq-border bg-tq-surface-alt p-2.5 text-left transition hover:border-cyan-500/50 lg:min-h-0"
          >
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>#{h.rank} {h.label || 'Whale'}</span>
              <span className="font-mono-num text-amber-300">{h.percentage.toFixed(2)}%</span>
            </div>
            <div className="mt-1 font-mono-num text-xs font-semibold text-slate-200">
              {shortAddr(h.address, 5, 5)}
            </div>
            <div className="font-mono-num text-[11px] text-slate-400">{fmtUsd(h.valueUsd, true)}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
