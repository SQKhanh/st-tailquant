'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Keyboard, Radio, RefreshCw } from 'lucide-react';
import type { DeskTabId } from './GuidedWalkthroughBanner';

export function TerminalCommandStrip({
  activeTab,
  lastSyncedAtMs,
  autoRefreshEnabled,
  onToggleAutoRefresh,
  onRefreshActiveDesk,
  onOpenShortcuts,
}: {
  activeTab: DeskTabId;
  lastSyncedAtMs: number;
  autoRefreshEnabled: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshActiveDesk: () => void;
  onOpenShortcuts: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => lastSyncedAtMs);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  const ageSec = Math.max(0, Math.round((nowMs - lastSyncedAtMs) / 1000));
  const deskLabel =
    activeTab === 'backtester'
      ? 'Desk 1'
      : activeTab === 'lp'
        ? 'Desk 2'
        : activeTab === 'execution'
          ? 'Desk 3'
          : 'Desk 4';

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tq-border bg-tq-surface px-3 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-2 font-mono-num text-tq-muted">
        <span className="inline-flex items-center gap-1.5 text-tq-ink">
          <Clock className="h-3.5 w-3.5 text-emerald-400" />
          <span data-testid="freshness-clock">Synced {ageSec}s ago</span>
        </span>
        <span className="hidden text-tq-muted sm:inline">· {deskLabel}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onRefreshActiveDesk}
          aria-label="Refresh active desk"
          className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-medium text-tq-ink hover:border-cyan-500/50 lg:min-h-0"
        >
          <RefreshCw className="h-3 w-3 text-cyan-400" />
          <span>Sync Now</span>
          <kbd className="hidden rounded border border-tq-border px-1 font-mono-num text-[10px] text-tq-muted sm:inline">
            R
          </kbd>
        </button>

        <button
          type="button"
          aria-pressed={autoRefreshEnabled}
          onClick={onToggleAutoRefresh}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold lg:min-h-0 ${
            autoRefreshEnabled
              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
              : 'border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink'
          }`}
        >
          <Radio className={`h-3 w-3 ${autoRefreshEnabled ? 'animate-pulse text-emerald-400' : ''}`} />
          <span>Auto-Refresh (30s): {autoRefreshEnabled ? 'ON' : 'OFF'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Open keyboard shortcuts help"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-md border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px] font-semibold text-tq-ink hover:border-emerald-500/50 lg:min-h-0 lg:min-w-0"
        >
          <Keyboard className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-mono-num">?</span>
        </button>
      </div>
    </div>
  );
}
