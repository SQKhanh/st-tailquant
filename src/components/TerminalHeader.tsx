'use client';

import React from 'react';
import { rememberDesk } from '@/features/shared/briefSnapshot';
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
  { id: 'backtester', label: 'DEX Backtester', mobileLabel: 'Backtest', icon: TrendingUp },
  { id: 'lp', label: 'LP Planner', mobileLabel: 'LP Planner', icon: Layers },
  { id: 'execution', label: 'Execution Auditor', mobileLabel: 'Execution', icon: ArrowLeftRight },
  { id: 'wallet', label: 'Wallet Risk', mobileLabel: 'Wallet', icon: ShieldCheck },
];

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
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2.5 py-1 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="hidden h-6 w-6 shrink-0 items-center justify-center rounded border border-tq-border bg-tq-surface min-[420px]:flex"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5">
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
            <h1 style={{ fontSize: '1rem' }} className="font-display shrink-0 whitespace-nowrap font-bold text-tq-ink-strong">
              TailQuant<span className="sr-only"> — {TABS.find(t => t.id === activeTab)?.label}</span>
            </h1>
            <span
              className={`inline-block h-1.5 w-1.5 shrink-0 rounded-[1px] ${
                health?.ok ? 'bg-[var(--tq-pos)]' : 'bg-[var(--tq-warn)]'
              }`}
              title={health?.ok ? 'CoinGecko + RPC + Jupiter Live' : 'Checking telemetry'}
            />
          </div>

          <nav
            aria-label="Quant Workbench Tabs Desktop"
            className="ml-2 hidden items-center border-l border-tq-border pl-2 lg:flex"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={String(TABS.indexOf(t) + 1)}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-1.5 border-b-2 px-2.5 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-tq-accent text-tq-ink-strong'
                      : 'border-transparent text-tq-muted hover:text-tq-ink'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-tq-accent' : 'text-tq-muted'}`} />
                  <span className="whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-1.5">
          <ThemeToggle />

          <button
            type="button"
            onClick={onStartTour}
            aria-label="Guided Tour"
            className="hidden items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-tq-muted hover:bg-tq-surface hover:text-tq-accent lg:inline-flex"
          >
            <Compass className="h-3.5 w-3.5 text-tq-accent" />
            <span>Tour</span>
          </button>

          <Link
            href="/brief?from=desk"
            onClick={() => rememberDesk(activeTab)}
            aria-label="60s Brief — risk report"
            className="inline-flex min-h-[44px] items-center gap-1 rounded bg-tq-accent px-2 py-1.5 text-xs font-bold text-tq-bg hover:opacity-90 lg:min-h-0"
          >
            <FileText className="hidden h-3.5 w-3.5 sm:inline" />
            <span>60s Brief</span>
          </Link>

          <Link
            href="/methodology"
            aria-label="Methodology and Formulas"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded border border-tq-border bg-tq-surface px-2 py-1 text-[11px] font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0 lg:min-w-0 lg:border-transparent lg:bg-transparent sm:px-2"
          >
            <BookOpen className="h-3.5 w-3.5 text-tq-muted" />
            <span className="hidden sm:inline">Methodology</span>
          </Link>
        </div>
      </div>

      <div className="border-t border-tq-border bg-tq-surface-alt lg:hidden">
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
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={String(TABS.indexOf(t) + 1)}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 border-b-2 px-1 py-1.5 text-center ${
                  active
                    ? 'border-tq-accent bg-tq-bg text-tq-ink-strong'
                    : 'border-transparent text-tq-muted hover:text-tq-ink'
                }`}
              >
                <Icon className={`hidden h-3.5 w-3.5 shrink-0 sm:block ${active ? 'text-tq-accent' : 'text-tq-muted'}`} />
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
