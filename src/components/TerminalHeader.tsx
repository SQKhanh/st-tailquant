'use client';

import React from 'react';
import Link from 'next/link';
import {
  Activity,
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
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'backtester', label: '1. DEX Backtester', mobileLabel: '1. Backtest', shortDesc: 'Dead+Live Cohort · 60/40 WF', icon: TrendingUp },
  { id: 'lp', label: '2. LP Planner', mobileLabel: '2. LP Risk', shortDesc: '1st-Passage + LVR', icon: Layers },
  { id: 'execution', label: '3. Execution Auditor', mobileLabel: '3. Exec', shortDesc: '5-Asset Depth · 7-Asset Corr', icon: ArrowLeftRight },
  { id: 'wallet', label: '4. Wallet Risk & Blink', mobileLabel: '4. Wallet', shortDesc: 'Anti-Spoof · HHI · Tx', icon: ShieldCheck },
];

function StatusBadge({ label, ok, detail }: { label: string; ok?: boolean; detail: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px]">
      <span
        className={`h-2 w-2 rounded-full ${
          ok === undefined ? 'bg-slate-600' : ok ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]' : 'bg-rose-400'
        }`}
      />
      <span className="text-tq-muted">{label}:</span>
      <span className="font-mono-num text-tq-ink">{detail}</span>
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
    <header className="sticky top-0 z-30 border-b border-tq-border bg-tq-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <div className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 min-[380px]:flex sm:h-9 sm:w-9">
            <Activity className="h-4 w-4 text-emerald-400 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 sm:gap-2">
              <span className="shrink-0 whitespace-nowrap text-sm font-bold tracking-tight text-tq-ink sm:text-base">
                TailQuant
              </span>
              <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                v12.2
              </span>
              <span
                className={`hidden h-2 w-2 shrink-0 rounded-full min-[360px]:inline-block xl:hidden ${
                  health?.ok ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
                title={health?.ok ? 'CoinGecko + RPC + Jupiter Live' : 'Checking telemetry'}
              />
            </div>
            <p className="hidden truncate text-[11px] text-tq-muted min-[1420px]:block">
              Solana Long-Tail Quantitative Desk · CoinGecko + Mainnet RPC + Jupiter + Blinks
            </p>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
          <div className="hidden items-center gap-2 xl:flex">
            <StatusBadge
              label="CoinGecko"
              ok={health?.services?.coingecko?.ok}
              detail={health?.services?.coingecko?.ok ? 'LIVE' : '...'}
            />
            <StatusBadge
              label="Solana RPC"
              ok={health?.services?.solanaRpc?.ok}
              detail={health?.services?.solanaRpc?.slot ? `#${health.services.solanaRpc.slot.toLocaleString()}` : '...'}
            />
            <StatusBadge
              label="Jupiter v1"
              ok={health?.services?.jupiter?.ok}
              detail={health?.services?.jupiter?.solOutUsdc ? `$${(health.services.jupiter.solOutUsdc * 10).toFixed(2)}` : '...'}
            />
          </div>

          <ThemeToggle />

          <button
            type="button"
            onClick={onStartTour}
            aria-label="Guided Tour"
            className="hidden min-h-[44px] items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20 lg:inline-flex lg:min-h-0"
          >
            <Compass className="h-3.5 w-3.5" />
            Guided Tour
          </button>

          <Link
            href="/brief"
            aria-label="60s Risk Brief"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 lg:min-h-0 sm:px-2.5"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">60s Risk Brief</span>
            <span className="sm:hidden">Brief</span>
          </Link>

          <Link
            href="/methodology"
            aria-label="Methodology and Formulas"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2 py-1 text-[11px] text-tq-ink hover:border-cyan-500/50 hover:text-cyan-300 lg:min-h-0 lg:min-w-0 sm:px-2.5"
          >
            <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Methodology</span>
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-2 sm:px-4">
        <nav aria-label="Quant Workbench Tabs" className="grid grid-cols-4 gap-1 pb-2 sm:gap-2 sm:pb-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-center lg:min-h-0 sm:justify-start sm:gap-2.5 sm:px-3 sm:py-2 sm:text-left ${
                  active
                    ? 'border-emerald-500/60 bg-emerald-500/10 text-tq-ink'
                    : 'border-tq-border bg-tq-surface text-tq-muted hover:text-tq-ink'
                }`}
              >
                <Icon className={`hidden h-4 w-4 shrink-0 sm:block ${active ? 'text-emerald-400' : 'text-tq-muted'}`} />
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-semibold leading-tight min-[360px]:text-[11px] sm:hidden">{t.mobileLabel}</div>
                  <div className="hidden truncate text-xs font-semibold sm:block">{t.label}</div>
                  <div className="hidden truncate text-[10px] text-tq-muted sm:block">{t.shortDesc}</div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
