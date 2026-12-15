'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Keyboard, Radio, RefreshCw } from 'lucide-react';
import type { HealthProbe } from '@/domain/shared/health';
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
  health: HealthProbe;
  lastSyncedAtMs: number | null;
  autoRefreshEnabled: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshActiveDesk: () => void;
  onOpenShortcuts: () => void;
  onQuickJumpAsset: (mint: string, pool: string) => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  const age = (at: number) => Math.max(0, Math.floor((nowMs - at) / 1_000)) + 's';
  const sol = health.solOutUsdc === null ? null : health.solOutUsdc * 10;

  return (
    <div className="border-b border-tq-border bg-tq-surface-alt text-[11px]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-1.5 px-2.5 py-1 sm:flex-wrap sm:gap-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 tnum text-tq-muted">
          <span className="inline-flex items-center gap-1" title="Last desk result loaded, including local cache. Not market data age.">
            <Clock className="hidden h-3 w-3 text-tq-accent sm:block" />
            <span data-testid="freshness-clock">Desk event {lastSyncedAtMs === null ? '—' : age(lastSyncedAtMs) + ' ago'}</span>
          </span>
          <span className="hidden text-tq-muted 2xl:inline">{DESK_NAMES[activeTab]}</span>
          <span className="font-medium text-tq-ink">
            <span className="hidden md:inline">Powered by </span>CoinGecko API
            {health.at !== null && (health.coingecko ? ' ✓' : ' N/A')}
          </span>
          <span
            data-testid="health-clock"
            className={health.state === 'Passed' ? 'text-tq-pos' : 'text-tq-warn'}
            title="CoinGecko, Solana RPC and Jupiter probe; cached samples expire after 60s."
          >
            Probe {health.state}{health.at !== null && ` · ${age(health.at)} ago`}
          </span>
          {sol !== null && health.jupiterAt !== null && (
            <span className="text-tq-ink" title="Jupiter 0.1 SOL to USDC probe scaled to 1 SOL. Not a spot price or executable quote.">
              Jupiter · SOL ≈ <strong className="text-tq-accent">{sol < 0.01 ? '<0.01' : sol.toFixed(2)} USDC</strong>
              {health.at !== null && age(health.at) !== age(health.jupiterAt) && ` · ${age(health.jupiterAt)} ago`}
            </span>
          )}
          {health.slot !== null && (
            <span className="hidden tnum text-tq-muted xl:inline">RPC #{health.slot.toLocaleString()}</span>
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

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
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
