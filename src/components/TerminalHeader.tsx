'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  BookOpen,
  Compass,
  FileText,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { DeskTabId } from '@/components/ui/GuidedWalkthroughBanner';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export interface TerminalHealthStatus {
  ok: boolean;
  version?: string;
  commitSha?: string;
  upstashConfigured?: boolean;
  cacheBackend?: string;
  latencyMs?: number;
  services?: {
    coingecko?: { ok: boolean; tier: string; status: number };
    solanaRpc?: { ok: boolean; slot: number | null };
    jupiter?: { ok: boolean; solOutUsdc: number | null };
  };
}

const TABS: Array<{
  id: DeskTabId;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'backtester', label: '1. DEX Backtester', mobileLabel: '1. Backtest', icon: TrendingUp },
  { id: 'lp', label: '2. LP Planner', mobileLabel: '2. LP Risk', icon: Layers },
  { id: 'execution', label: '3. Execution Auditor', mobileLabel: '3. Exec', icon: ArrowLeftRight },
  { id: 'wallet', label: '4. Wallet Risk & Blink', mobileLabel: '4. Wallet', icon: ShieldCheck },
];

function StatusSegment({ label, ok, detail }: { label: string; ok?: boolean; detail: string }) {
  const dotColor =
    ok === undefined ? 'bg-tq-muted' : ok ? 'bg-[var(--tq-pos)]' : 'bg-[var(--tq-neg)]';
  return (
    <div className="flex items-center gap-1.5 border-l border-tq-border pl-2.5 text-[11px]">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-[1px] ${dotColor}`} aria-hidden="true" />
      <span className="text-tq-muted">{label}</span>
      <span className="tnum font-medium text-tq-ink">{detail}</span>
    </div>
  );
}

export function TerminalHeader({
  activeTab,
  setActiveTab,
  health,
  onStartTour,
}: {
  activeTab: DeskTabId;
  setActiveTab: (t: DeskTabId) => void;
  health: TerminalHealthStatus | null;
  onStartTour: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-tq-border bg-tq-bg">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-2.5 py-1.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <div
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded border border-tq-border bg-tq-surface min-[380px]:flex"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
              <path
                d="M4 17L9 11.5L13 14L20 6"
                stroke="var(--tq-accent)"
                strokeWidth="2.2"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
              <path
                d="M15.5 6H20V10.5"
                stroke="var(--tq-accent)"
                strokeWidth="2.2"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
            </svg>
          </div>

          <div className="flex min-w-0 items-center gap-1.5">
            <span className="font-display shrink-0 whitespace-nowrap text-sm font-bold text-tq-ink-strong sm:text-base">
              TailQuant
            </span>
            <span className="tnum shrink-0 rounded border border-tq-border bg-tq-surface-alt px-1.5 py-0.5 text-[10px] font-semibold text-tq-accent">
              v13.0
            </span>
            <span
              className={`hidden h-1.5 w-1.5 shrink-0 rounded-[1px] min-[360px]:inline-block xl:hidden ${
                health?.ok ? 'bg-[var(--tq-pos)]' : 'bg-[var(--tq-warn)]'
              }`}
              title={health?.ok ? 'CoinGecko + RPC + Jupiter Live' : 'Checking telemetry'}
            />
          </div>

          <div className="hidden items-center gap-2.5 xl:flex">
            <StatusSegment
              label="CoinGecko"
              ok={health?.services?.coingecko?.ok}
              detail={health?.services?.coingecko?.ok ? 'Analyst LIVE' : '...'}
            />
            <StatusSegment
              label="Solana RPC"
              ok={health?.services?.solanaRpc?.ok}
              detail={
                health?.services?.solanaRpc?.slot
                  ? `#${health.services.solanaRpc.slot.toLocaleString()}`
                  : '...'
              }
            />
            <StatusSegment
              label="Jupiter"
              ok={health?.services?.jupiter?.ok}
              detail={
                health?.services?.jupiter?.solOutUsdc
                  ? `$${(health.services.jupiter.solOutUsdc * 10).toFixed(2)}`
                  : '...'
              }
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-1.5">
          <ThemeToggle />

          <button
            type="button"
            onClick={onStartTour}
            aria-label="Guided Tour"
            className="hidden min-h-[44px] items-center gap-1.5 rounded border border-tq-border bg-tq-surface px-2.5 py-1 text-[11px] font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:inline-flex lg:min-h-0"
          >
            <Compass className="h-3.5 w-3.5 text-tq-accent" />
            <span>Guided Tour</span>
          </button>

          <Link
            href="/brief"
            aria-label="60s Risk Brief"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2 py-1 text-[11px] font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0 sm:px-2.5"
          >
            <FileText className="h-3.5 w-3.5 text-tq-warn" />
            <span className="hidden sm:inline">60s Risk Brief</span>
            <span className="sm:hidden">Brief</span>
          </Link>

          <Link
            href="/methodology"
            aria-label="Methodology and Formulas"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded border border-tq-border bg-tq-surface px-2 py-1 text-[11px] font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0 lg:min-w-0 sm:px-2.5"
          >
            <BookOpen className="h-3.5 w-3.5 text-tq-muted" />
            <span className="hidden sm:inline">Methodology</span>
          </Link>
        </div>
      </div>

      <div className="border-t border-tq-border bg-tq-surface-alt">
        <nav
          aria-label="Quant Workbench Tabs"
          className="mx-auto grid max-w-[1440px] grid-cols-4 divide-x divide-tq-border"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 border-b-2 px-1 py-1.5 text-center transition-colors lg:min-h-0 lg:py-2 sm:px-3 ${
                  active
                    ? 'border-tq-accent bg-tq-bg text-tq-ink-strong'
                    : 'border-transparent text-tq-muted hover:bg-tq-surface hover:text-tq-ink'
                }`}
              >
                <Icon
                  className={`hidden h-3.5 w-3.5 shrink-0 sm:block ${
                    active ? 'text-tq-accent' : 'text-tq-muted'
                  }`}
                />
                <span className="truncate text-[10px] font-semibold leading-tight min-[360px]:text-[11px] sm:hidden">
                  {t.mobileLabel}
                </span>
                <span className="hidden truncate text-xs font-semibold sm:block">{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
