'use client';

import React, { useEffect, useState } from 'react';
import {
  TerminalHeader,
  type TerminalHealthStatus,
} from '@/components/TerminalHeader';
import { BrandAttribution } from '@/components/ui/BrandAttribution';
import {
  DESK_TOUR_STEPS,
  GuidedWalkthroughBanner,
  type DeskTabId,
} from '@/components/ui/GuidedWalkthroughBanner';
import { QuantTooltipGroup } from '@/components/ui/QuantTooltip';
import { safeFetchJson } from '@/features/shared/fetchClient';
import { BacktesterTab } from '@/features/backtester/BacktesterTab';
import { ExecutionTab } from '@/features/execution/ExecutionTab';
import { LpPlannerTab } from '@/features/lp/LpPlannerTab';
import { WalletRiskTab } from '@/features/wallet/WalletRiskTab';

export function TailQuantTerminal() {
  const [activeTab, setActiveTab] = useState<DeskTabId>('backtester');
  const [selectedPoolOverride, setSelectedPoolOverride] = useState<string | null>(null);
  const [selectedMintOverride, setSelectedMintOverride] = useState<string | null>(null);
  const [execOverride, setExecOverride] = useState<{
    key: string;
    mint?: string | null;
    pool?: string | null;
    orderUsd?: number | null;
    direction?: 'buy' | 'sell' | null;
  }>({ key: 'exec-init' });
  const [selectedWalletOverride, setSelectedWalletOverride] = useState<string | null>(null);
  const [health, setHealth] = useState<TerminalHealthStatus | null>(null);
  const [tourStepIdx, setTourStepIdx] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get('tab') as DeskTabId | null;
      const mintParam = sp.get('mint');
      const poolParam = sp.get('pool');
      const walletParam = sp.get('wallet');
      const orderParam = Number(sp.get('orderUsd'));
      const dirParam = sp.get('direction') === 'sell' ? 'sell' : sp.get('direction') === 'buy' ? 'buy' : null;
      if (poolParam) setSelectedPoolOverride(poolParam);
      if (mintParam && tabParam === 'lp') setSelectedMintOverride(mintParam);
      if (walletParam) setSelectedWalletOverride(walletParam);
      if (tabParam === 'execution' && (mintParam || poolParam || Number.isFinite(orderParam))) {
        setExecOverride({
          key: `url-${mintParam || ''}-${poolParam || ''}-${orderParam || ''}`,
          mint: mintParam,
          pool: poolParam,
          orderUsd: Number.isFinite(orderParam) && orderParam >= 100 ? orderParam : null,
          direction: dirParam,
        });
      }
      if (tabParam && ['backtester', 'lp', 'execution', 'wallet'].includes(tabParam)) {
        setActiveTab(tabParam);
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const loadHealth = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const json = await safeFetchJson<TerminalHealthStatus>('/api/health');
        setHealth(json);
      } catch {
        // Keep last health reading softly during transient glitches
      }
    };
    const onVisChange = () => {
      if (!document.hidden) void loadHealth();
    };
    void loadHealth();
    const id = setInterval(() => void loadHealth(), 60_000);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const routeToExecution = (
    mint: string,
    opts?: { pool?: string | null; orderUsd?: number | null; direction?: 'buy' | 'sell' }
  ) => {
    setExecOverride({
      key: `exec-${mint}-${opts?.pool || ''}-${opts?.orderUsd || ''}-${opts?.direction || ''}`,
      mint,
      pool: opts?.pool ?? null,
      orderUsd: opts?.orderUsd ?? null,
      direction: opts?.direction ?? 'buy',
    });
    setActiveTab('execution');
  };

  const jumpToTourStep = (idx: number) => {
    const clamped = Math.max(0, Math.min(DESK_TOUR_STEPS.length - 1, idx));
    setTourStepIdx(clamped);
    setActiveTab(DESK_TOUR_STEPS[clamped].tab);
  };

  return (
    <QuantTooltipGroup>
      <div className="min-h-screen bg-tq-bg text-tq-ink">
        <TerminalHeader
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          health={health}
          onStartTour={() => jumpToTourStep(0)}
        />

        {tourStepIdx !== null && (
          <GuidedWalkthroughBanner
            stepIdx={tourStepIdx}
            onSelectStep={jumpToTourStep}
            onClose={() => setTourStepIdx(null)}
          />
        )}

        <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-4 sm:py-5">
          {activeTab === 'backtester' && (
            <BacktesterTab
              key={selectedPoolOverride || 'bt-default'}
              selectedPoolOverride={selectedPoolOverride}
              onInspectLp={(mint) => {
                setSelectedMintOverride(mint);
                setActiveTab('lp');
              }}
              onAuditExecution={(mint, pool) => routeToExecution(mint, { pool, direction: 'buy' })}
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
              key={execOverride.key}
              initialMint={execOverride.mint}
              initialPool={execOverride.pool}
              initialOrderUsd={execOverride.orderUsd}
              initialDirection={execOverride.direction}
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
              onRouteDerisk={(mint, orderUsd) =>
                routeToExecution(mint, { orderUsd, direction: 'sell' })
              }
            />
          )}
        </main>

        <footer className="border-t border-tq-border/80 bg-tq-surface-alt py-4 text-xs text-tq-muted">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono-num text-[11px] text-tq-ink">
              TailQuant v10.0 — Institutional Solana DEX Quant &amp; Risk Terminal
            </span>
            <BrandAttribution />
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}
