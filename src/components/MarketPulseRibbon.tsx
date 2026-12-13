'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Keyboard, Radio, RefreshCw } from 'lucide-react';
import type { TerminalHealthStatus } from '@/components/TerminalHeader';
import type { DeskTabId } from '@/components/ui/GuidedWalkthroughBanner';
import { PRESET_TOKENS } from '@/domain/shared/presets';

const DESK_NAMES: Record<DeskTabId, string> = {
  backtester: 'Desk 1 · Cohort Backtester',
  lp: 'Desk 2 · CLMM Candle Replay & LVR',
  execution: 'Desk 3 · Jupiter Depth',
  wallet: 'Desk 4 · Wallet Forensics',
};

const QUICK_BENCHMARKS = PRESET_TOKENS.filter((t) =>
  ['SOL', 'JUP', 'BONK', 'RAY', 'NVDAx'].includes(t.symbol)
);

export function MarketPulseRibbon({
  activeTab,
  health,
  lastSyncedAtMs,
  autoRefreshEnabled,
  onToggleAutoRefresh,
  onRefreshActiveDesk,
  onOpenShortcuts,
  onQuickJumpAsset,
}: {
  activeTab: DeskTabId;
  health: TerminalHealthStatus | null;
  lastSyncedAtMs: number;
  autoRefreshEnabled: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshActiveDesk: () => void;
  onOpenShortcuts: () => void;
  onQuickJumpAsset: (mint: string, pool: string) => void;
}) {
  const [nowMs, setNowMs] = useState(() => lastSyncedAtMs);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  const ageSec = Math.max(0, Math.round((nowMs - lastSyncedAtMs) / 1000));
  const solSpot = health?.services?.jupiter?.solOutUsdc
    ? `$${(health.services.jupiter.solOutUsdc * 10).toFixed(2)}`
    : null;
  const rpcSlot = health?.services?.solanaRpc?.slot
    ? `#${health.services.solanaRpc.slot.toLocaleString()}`
    : null;

  return (
    <div className="border-b border-tq-border bg-tq-surface-alt text-[11px]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-2.5 py-1 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tnum text-tq-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-tq-ink">
            <Clock className="h-3 w-3 text-tq-accent" />
            <span data-testid="freshness-clock"><span className="hidden sm:inline">Desk </span>{ageSec}s ago</span>
          </span>
          <span className="hidden text-tq-border sm:inline">|</span>
          <span className="hidden text-tq-muted 2xl:inline">{DESK_NAMES[activeTab]}</span>
          {solSpot && (
            <>
              <span className="hidden text-tq-border 2xl:inline">|</span>
              <span className="tnum text-tq-ink">
                SOL <span className="font-semibold text-tq-accent">{solSpot}</span>
              </span>
            </>
          )}
          <span className="hidden text-tq-border md:inline">|</span>
          <span className="hidden font-medium text-tq-ink md:inline">
            Powered by CoinGecko API ·{' '}
            <span className={health?.services?.coingecko?.ok === false ? 'text-tq-warn' : 'text-tq-pos'}>
              {health?.services?.coingecko?.ok ? 'Online' : health ? 'Degraded' : 'Checking'}
            </span>
          </span>
          {rpcSlot && (
            <>
              <span className="hidden text-tq-border xl:inline">|</span>
              <span className="hidden tnum text-tq-muted xl:inline">RPC {rpcSlot}</span>
            </>
          )}
          <div className="hidden items-center gap-1.5 border-l border-tq-border pl-2.5 lg:flex">
            <span className="text-[10px] text-tq-muted">Jump Exec:</span>
            {QUICK_BENCHMARKS.map((tk) => (
              <button
                key={tk.symbol}
                type="button"
                aria-label={`Audit ${tk.symbol} in Execution Desk`}
                onClick={() => onQuickJumpAsset(tk.mint, tk.defaultPool)}
                className="px-1 py-0.5 text-[10px] font-medium text-tq-ink hover:text-tq-accent"
              >
                {tk.symbol}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onRefreshActiveDesk}
            title="Refresh active desk"
            className="inline-flex min-h-[44px] min-w-[44px] justify-center lg:min-w-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-tq-ink hover:bg-tq-surface hover:text-tq-accent lg:min-h-0"
          >
            <RefreshCw className="h-3 w-3 text-tq-accent" />
            <span className="sr-only sm:not-sr-only">Sync Now</span>
            <kbd className="hidden rounded border border-tq-border px-1 tq-code text-[10px] text-tq-muted sm:inline">
              R
            </kbd>
          </button>

          <button
            type="button"
            aria-pressed={autoRefreshEnabled}
            title="Auto-refresh every 30 seconds"
            onClick={onToggleAutoRefresh}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium lg:min-h-0 ${
              autoRefreshEnabled
                ? 'bg-tq-accent-soft text-tq-accent'
                : 'text-tq-muted hover:text-tq-ink'
            }`}
          >
            <Radio className={`h-3 w-3 ${autoRefreshEnabled ? 'text-tq-accent' : 'text-tq-muted'}`} />
            <span><span className="hidden sm:inline">Auto-refresh (30s)</span><span className="sm:hidden">30s</span> {autoRefreshEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Open keyboard shortcuts help"
            className="hidden sm:inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-tq-ink hover:text-tq-accent lg:min-h-0 lg:min-w-0"
          >
            <Keyboard className="h-3.5 w-3.5 text-tq-accent" />
            <span className="tq-code">?</span>
          </button>
        </div>
      </div>
    </div>
  );
}
