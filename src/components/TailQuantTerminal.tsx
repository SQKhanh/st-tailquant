'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, BarChart3, BookOpen, Layers, Shield, SlidersHorizontal } from 'lucide-react';
import { QuantTooltipGroup } from '@/components/QuantTooltip';
import { QuickTourButton, type TourTabId } from '@/components/QuickTourController';
import { BacktesterTab } from '@/components/tabs/BacktesterTab';
import { ExecutionTab } from '@/components/tabs/ExecutionTab';
import { LpPlannerTab } from '@/components/tabs/LpPlannerTab';
import { WalletRiskTab } from '@/components/tabs/WalletRiskTab';
import type { SolanaPoolSummary } from '@/lib/types';

interface HealthStatus {
  ok: boolean;
  services?: {
    coingecko?: { ok: boolean; tier: string; status: number };
    solanaRpc?: { ok: boolean; slot: number | null };
    jupiter?: { ok: boolean; solOutUsdc: number | null };
  };
}

export function TailQuantTerminal() {
  const [activeTab, setActiveTab] = useState<TourTabId>('backtester');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [discoveryPools, setDiscoveryPools] = useState<{
    trending: SolanaPoolSummary[];
    newPools: SolanaPoolSummary[];
  }>({ trending: [], newPools: [] });

  // Cross-module drill-down state
  const [jumpPool, setJumpPool] = useState<string | null>(null);
  const [jumpMint, setJumpMint] = useState<string | null>(null);
  const [jumpExecPool, setJumpExecPool] = useState<string | null>(null);
  const [jumpWallet, setJumpWallet] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/health')
      .then((r) => r.json())
      .then((j: HealthStatus) => setHealth(j))
      .catch(() => null);

    void fetch('/api/pools')
      .then((r) => r.json())
      .then((j: { trending?: SolanaPoolSummary[]; newPools?: SolanaPoolSummary[] }) => {
        setDiscoveryPools({
          trending: j.trending || [],
          newPools: j.newPools || [],
        });
      })
      .catch(() => null);
  }, []);

  const tabs: Array<{
    id: TourTabId;
    label: string;
    shortLabel: string;
    sub: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'backtester',
      label: 'DEX Backtester',
      shortLabel: 'Backtester',
      sub: 'Zero Survivorship Bias + VaR',
      icon: <BarChart3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />,
    },
    {
      id: 'lp',
      label: 'LP Risk Lab',
      shortLabel: 'LP Lab',
      sub: 'IL Shock + Whale Holders',
      icon: <Layers className="h-3.5 w-3.5 sm:h-4 sm:w-4" />,
    },
    {
      id: 'execution',
      label: 'Execution, Perps & RWA',
      shortLabel: 'Exec & RWA',
      sub: 'Jupiter + Funding + xStocks',
      icon: <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />,
    },
    {
      id: 'wallet',
      label: 'Wallet Risk & Blink',
      shortLabel: 'Wallet & Blink',
      sub: 'HHI + 30d β Stress + Tx',
      icon: <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4" />,
    },
  ];

  return (
    <QuantTooltipGroup>
      <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-[#090d16] text-slate-200">
        {/* Institutional Header (Single-Row Desktop, Compact Mobile 390px) */}
        <header className="border-b border-slate-800 bg-[#0b101b]/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2 lg:flex-row lg:items-center lg:justify-between lg:gap-3 sm:px-4 sm:py-2.5">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 sm:h-9 sm:w-9">
                  <Activity className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                      TailQuant
                    </h1>
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold uppercase text-emerald-300">
                      v5.0
                    </span>
                  </div>
                  <p className="hidden truncate text-[11px] text-slate-400 xl:block">
                    Dead Cohort · CLMM Breach · Per-Step Jupiter · Wallet PnL
                  </p>
                </div>
              </div>

              {/* Mobile-only compact action buttons */}
              <div className="flex shrink-0 items-center gap-1 sm:hidden">
                <QuickTourButton onSelectTab={setActiveTab} />
                <Link
                  href="/brief"
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300"
                >
                  <span>Brief</span>
                </Link>
                <Link
                  href="/methodology"
                  className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-300"
                >
                  <span>Math</span>
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[10px] lg:flex-nowrap lg:whitespace-nowrap sm:gap-1.5 sm:text-[11px]">
              <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                <QuickTourButton onSelectTab={setActiveTab} />
                <Link
                  href="/brief"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-sans text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Risk Brief
                </Link>
                <Link
                  href="/methodology"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 font-sans text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Methodology
                </Link>
              </div>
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
                detail={
                  health?.services?.solanaRpc?.slot
                    ? `#${health.services.solanaRpc.slot.toLocaleString()}`
                    : '...'
                }
              />
              <StatusBadge
                label="Jupiter v1"
                shortLabel="JUP"
                ok={health?.services?.jupiter?.ok}
                detail={
                  health?.services?.jupiter?.solOutUsdc
                    ? `$${(health.services.jupiter.solOutUsdc * 10).toFixed(2)}`
                    : '...'
                }
              />
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="mx-auto max-w-7xl px-3 sm:px-4">
            <nav
              className="grid grid-cols-2 gap-1.5 pb-2 md:grid-cols-4 sm:pb-2.5"
              aria-label="Quant Modules"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition sm:gap-2.5 sm:px-3 sm:py-2 ${
                      isActive
                        ? 'border-emerald-500/60 bg-[#131d2e] text-white shadow-sm'
                        : 'border-slate-800/80 bg-[#0d1320] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span className={isActive ? 'text-emerald-400' : 'text-slate-500'}>
                      {tab.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold sm:hidden">
                        {tab.shortLabel}
                      </div>
                      <div className="hidden truncate text-xs font-semibold sm:block">
                        {tab.label}
                      </div>
                      <div className="hidden truncate text-[10px] text-slate-500 sm:block">
                        {tab.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* Active Workspace */}
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-3 sm:px-4 sm:py-4">
          {activeTab === 'backtester' && (
            <BacktesterTab
              discoveryPools={discoveryPools}
              selectedPoolOverride={jumpPool}
              onJumpToLp={(mint) => {
                setJumpMint(mint);
                setActiveTab('lp');
              }}
              onJumpToExecution={(mint, pool) => {
                setJumpMint(mint);
                setJumpExecPool(pool);
                setActiveTab('execution');
              }}
            />
          )}
          {activeTab === 'lp' && (
            <LpPlannerTab
              selectedMintOverride={jumpMint}
              onScanHolderWallet={(addr) => {
                setJumpWallet(addr);
                setActiveTab('wallet');
              }}
            />
          )}
          {activeTab === 'execution' && (
            <ExecutionTab
              selectedMintOverride={jumpMint}
              selectedPoolOverride={jumpExecPool}
              onJumpToBacktest={(pool) => {
                setJumpPool(pool);
                setActiveTab('backtester');
              }}
            />
          )}
          {activeTab === 'wallet' && <WalletRiskTab selectedWalletOverride={jumpWallet} />}
        </main>

        {/* Attribution Footer */}
        <footer className="border-t border-slate-800 bg-[#0b101b] py-3 text-xs text-slate-400">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                <a
                  href="https://www.coingecko.com/en/api"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  Data powered by CoinGecko API
                </a>{' '}
                · On-chain DEX data by GeckoTerminal
              </span>
              <span className="text-slate-600">|</span>
              <span>Onchain State: Solana Mainnet RPC</span>
              <span className="text-slate-600">|</span>
              <span>Routing Quotes: Jupiter Swap v1 &amp; Solana Actions v2.1.3</span>
            </div>
            <div className="font-mono-num text-[11px] text-slate-500">
              Zero Simulated Data · All Calculations Tested
            </div>
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}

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
    <div className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#111827] px-2 py-0.5 sm:gap-1.5 sm:px-2.5 sm:py-1">
      <span
        className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${
          ok === undefined ? 'bg-slate-500' : ok ? 'bg-emerald-400' : 'bg-rose-500'
        }`}
      />
      <span className="text-slate-400 sm:hidden">{shortLabel}:</span>
      <span className="hidden text-slate-400 sm:inline">{label}:</span>
      <span className={ok ? 'text-emerald-300' : 'text-slate-300'}>{detail}</span>
    </div>
  );
}
