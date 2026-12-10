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
  const [visitedTabs, setVisitedTabs] = useState<Record<DeskTabId, boolean>>({
    backtester: true,
    lp: false,
    execution: false,
    wallet: false,
  });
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

  const selectTab = (tab: DeskTabId) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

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
        setVisitedTabs((prev) => ({ ...prev, [tabParam]: true }));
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
    selectTab('execution');
  };

  const jumpToTourStep = (idx: number) => {
    const clamped = Math.max(0, Math.min(DESK_TOUR_STEPS.length - 1, idx));
    setTourStepIdx(clamped);
    selectTab(DESK_TOUR_STEPS[clamped].tab);
  };

  return (
    <QuantTooltipGroup>
      <div className="min-h-screen w-full overflow-x-clip bg-tq-bg text-tq-ink">
        <TerminalHeader
          activeTab={activeTab}
          setActiveTab={selectTab}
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

        <main className="mx-auto w-full min-w-0 max-w-[1440px] overflow-x-clip px-3 py-4 sm:px-4 sm:py-5">
          <div className={activeTab === 'backtester' ? 'min-w-0' : 'hidden'}>
            <BacktesterTab
              key={selectedPoolOverride || 'bt-default'}
              selectedPoolOverride={selectedPoolOverride}
              onInspectLp={(mint) => {
                setSelectedMintOverride(mint);
                selectTab('lp');
              }}
              onAuditExecution={(mint, pool) => routeToExecution(mint, { pool, direction: 'buy' })}
            />
          </div>
          {visitedTabs.lp && (
            <div className={activeTab === 'lp' ? 'min-w-0' : 'hidden'}>
              <LpPlannerTab
                key={selectedMintOverride || 'lp-default'}
                selectedMintOverride={selectedMintOverride}
                onScanHolderWallet={(addr) => {
                  setSelectedWalletOverride(addr);
                  selectTab('wallet');
                }}
              />
            </div>
          )}
          {visitedTabs.execution && (
            <div className={activeTab === 'execution' ? 'min-w-0' : 'hidden'}>
              <ExecutionTab
                key={execOverride.key}
                initialMint={execOverride.mint}
                initialPool={execOverride.pool}
                initialOrderUsd={execOverride.orderUsd}
                initialDirection={execOverride.direction}
                onJumpToBacktest={(poolAddr) => {
                  setSelectedPoolOverride(poolAddr);
                  selectTab('backtester');
                }}
              />
            </div>
          )}
          {visitedTabs.wallet && (
            <div className={activeTab === 'wallet' ? 'min-w-0' : 'hidden'}>
              <WalletRiskTab
                key={selectedWalletOverride || 'wallet-default'}
                selectedWalletOverride={selectedWalletOverride}
                onRouteDerisk={(mint, orderUsd) =>
                  routeToExecution(mint, { orderUsd, direction: 'sell' })
                }
              />
            </div>
          )}
        </main>

        <footer className="border-t border-tq-border/80 bg-tq-surface-alt py-4 text-xs text-tq-muted">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono-num text-[11px] text-tq-ink">
              TailQuant v11.1 — Institutional Solana DEX Quant &amp; Risk Terminal
            </span>
            <BrandAttribution />
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}
