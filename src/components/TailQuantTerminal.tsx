'use client';

import React, { useEffect, useState } from 'react';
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
import {
  DESK_TOUR_STEPS,
  GuidedWalkthroughBanner,
  type DeskTabId,
} from '@/components/ui/GuidedWalkthroughBanner';
import { QuantTooltipGroup } from '@/components/ui/QuantTooltip';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { BacktesterTab } from '@/features/backtester/BacktesterTab';
import { ExecutionTab } from '@/features/execution/ExecutionTab';
import { LpPlannerTab } from '@/features/lp/LpPlannerTab';
import { WalletRiskTab } from '@/features/wallet/WalletRiskTab';

interface HealthStatus {
  ok: boolean;
  services?: {
    coingecko?: { ok: boolean; tier: string; status: number };
    solanaRpc?: { ok: boolean; slot: number | null };
    jupiter?: { ok: boolean; solOutUsdc: number | null };
  };
}

const TABS: Array<{
  id: DeskTabId;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'backtester', label: '1. DEX Backtester', shortDesc: 'Dead+Live Cohort · 60/40 WF', icon: TrendingUp },
  { id: 'lp', label: '2. LP Planner', shortDesc: '1st-Passage + LVR', icon: Layers },
  { id: 'execution', label: '3. Execution Auditor', shortDesc: '5-Asset Matrix · Net Arb', icon: ArrowLeftRight },
  { id: 'wallet', label: '4. Wallet Risk & Blink', shortDesc: 'Anti-Spoof · HHI · Tx', icon: ShieldCheck },
];

function StatusBadge({
  label,
  shortLabel,
  ok,
  detail,
}: {
  label: string;
  shortLabel: string;
  ok?: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px]">
      <span
        className={`h-2 w-2 rounded-full ${
          ok === undefined ? 'bg-slate-600' : ok ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]' : 'bg-rose-400'
        }`}
      />
      <span className="hidden text-tq-muted sm:inline">{label}:</span>
      <span className="text-tq-muted sm:hidden">{shortLabel}:</span>
      <span className="font-mono-num text-tq-ink">{detail}</span>
    </div>
  );
}

export function TailQuantTerminal() {
  const [activeTab, setActiveTab] = useState<DeskTabId>('backtester');
  const [selectedPoolOverride, setSelectedPoolOverride] = useState<string | null>(null);
  const [selectedMintOverride, setSelectedMintOverride] = useState<string | null>(null);
  const [selectedWalletOverride, setSelectedWalletOverride] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [tourStepIdx, setTourStepIdx] = useState<number | null>(null);

  useEffect(() => {
    const loadHealth = async () => {
      try {
        const res = await fetch('/api/health');
        const json = (await res.json()) as HealthStatus;
        setHealth(json);
      } catch {
        setHealth(null);
      }
    };
    void loadHealth();
    const id = setInterval(() => void loadHealth(), 30_000);
    return () => clearInterval(id);
  }, []);

  const jumpToTourStep = (idx: number) => {
    const clamped = Math.max(0, Math.min(DESK_TOUR_STEPS.length - 1, idx));
    setTourStepIdx(clamped);
    setActiveTab(DESK_TOUR_STEPS[clamped].tab);
  };

  return (
    <QuantTooltipGroup>
      <div className="min-h-screen bg-tq-bg text-tq-ink transition-colors duration-150">
        <header className="sticky top-0 z-30 border-b border-tq-border bg-tq-bg/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15">
                <Activity className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-tight text-tq-ink">TailQuant</span>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                    v8.0
                  </span>
                </div>
                <p className="text-[11px] text-tq-muted">
                  Solana Long-Tail Quantitative Desk · CoinGecko + Mainnet RPC + Jupiter + Blinks
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label="CoinGecko"
                shortLabel="CG"
                ok={health?.services?.coingecko?.ok}
                detail={health?.services?.coingecko?.ok ? 'LIVE' : '...'}
              />
              <StatusBadge
                label="Solana RPC"
                shortLabel="RPC"
                ok={health?.services?.solanaRpc?.ok}
                detail={health?.services?.solanaRpc?.slot ? `#${health.services.solanaRpc.slot.toLocaleString()}` : '...'}
              />
              <StatusBadge
                label="Jupiter v1"
                shortLabel="JUP"
                ok={health?.services?.jupiter?.ok}
                detail={health?.services?.jupiter?.solOutUsdc ? `$${(health.services.jupiter.solOutUsdc * 10).toFixed(2)}` : '...'}
              />

              <ThemeToggle />

              <button
                type="button"
                onClick={() => jumpToTourStep(0)}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
              >
                <Compass className="h-3.5 w-3.5" />
                Guided Tour
              </button>

              <Link
                href="/brief"
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
              >
                <FileText className="h-3.5 w-3.5" />
                60s Risk Brief
              </Link>

              <Link
                href="/methodology"
                className="inline-flex items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1 text-[11px] text-tq-ink hover:border-cyan-500/50 hover:text-cyan-300"
              >
                <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                Methodology
              </Link>
            </div>
          </div>

          <div className="mx-auto max-w-[1440px] px-4">
            <nav aria-label="Quant Workbench Tabs" className="grid grid-cols-2 gap-2 pb-3 lg:grid-cols-4">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/10 text-tq-ink'
                        : 'border-tq-border bg-tq-surface text-tq-muted hover:text-tq-ink'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-tq-muted'}`} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{t.label}</div>
                      <div className="truncate text-[10px] text-tq-muted">{t.shortDesc}</div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {tourStepIdx !== null && (
          <GuidedWalkthroughBanner
            stepIdx={tourStepIdx}
            onSelectStep={jumpToTourStep}
            onClose={() => setTourStepIdx(null)}
          />
        )}

        <main className="mx-auto max-w-[1440px] px-4 py-5">
          {activeTab === 'backtester' && (
            <BacktesterTab
              key={selectedPoolOverride || 'bt-default'}
              selectedPoolOverride={selectedPoolOverride}
              onInspectLp={(mint) => {
                setSelectedMintOverride(mint);
                setActiveTab('lp');
              }}
            />
          )}
          {activeTab === 'lp' && (
            <LpPlannerTab
              key={selectedMintOverride || 'lp-default'}
              selectedMintOverride={selectedMintOverride}
              onScanHolderWallet={(addr) => {
                setSelectedWalletOverride(addr);
                setActiveTab('wallet');
              }}
            />
          )}
          {activeTab === 'execution' && (
            <ExecutionTab
              onJumpToBacktest={(poolAddr) => {
                setSelectedPoolOverride(poolAddr);
                setActiveTab('backtester');
              }}
            />
          )}
          {activeTab === 'wallet' && (
            <WalletRiskTab
              key={selectedWalletOverride || 'wallet-default'}
              selectedWalletOverride={selectedWalletOverride}
            />
          )}
        </main>

        <footer className="border-t border-tq-border/80 bg-tq-surface-alt py-4 text-xs text-slate-500">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4">
            <span>TailQuant v8.0 — Analytical Research Desk Only (Not Financial Advice).</span>
            <span>
              Powered by{' '}
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-emerald-400 hover:underline"
              >
                CoinGecko API (Analyst)
              </a>
              , Solana Mainnet RPC &amp; Jupiter Swap v1
            </span>
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}
