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
import {
  parsePermalinkSearchParams,
  type TailQuantPermalinkState,
} from '@/domain/shared/permalink';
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
  const [initialPermalink, setInitialPermalink] = useState<TailQuantPermalinkState | null>(null);
  const [permalinkKey, setPermalinkKey] = useState('init');
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [health, setHealth] = useState<TerminalHealthStatus | null>(null);
  const [tourStepIdx, setTourStepIdx] = useState<number | null>(null);

  const selectTab = (tab: DeskTabId) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

  useEffect(() => {
    const t = setTimeout(() => {
      const parsed = parsePermalinkSearchParams(window.location.search);
      const hasParams = Object.keys(parsed).length > 0;
      if (hasParams) {
        setInitialPermalink(parsed);
        setPermalinkKey(window.location.search || 'qs');
      }
      if (parsed.tab === 'backtester' && parsed.pool) setSelectedPoolOverride(parsed.pool);
      if (parsed.tab === 'lp' && parsed.mint) setSelectedMintOverride(parsed.mint);
      if (parsed.tab === 'wallet' && parsed.address) setSelectedWalletOverride(parsed.address);
      if (parsed.tab === 'execution' && (parsed.mint || parsed.pool || parsed.sizeUsd || parsed.dir)) {
        setExecOverride({
          key: `url-${parsed.mint || ''}-${parsed.pool || ''}-${parsed.sizeUsd || ''}-${parsed.dir || ''}`,
          mint: parsed.mint ?? null,
          pool: parsed.pool ?? null,
          orderUsd: parsed.sizeUsd ?? null,
          direction: parsed.dir ?? null,
        });
      }
      if (parsed.tab) {
        setActiveTab(parsed.tab);
        setVisitedTabs((prev) => ({ ...prev, [parsed.tab!]: true }));
      }
      setUrlHydrated(true);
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
              key={selectedPoolOverride || `bt-${permalinkKey}`}
              selectedPoolOverride={selectedPoolOverride}
              initialPermalink={initialPermalink}
              isActive={urlHydrated && activeTab === 'backtester'}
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
                key={selectedMintOverride || `lp-${permalinkKey}`}
                selectedMintOverride={selectedMintOverride}
                initialPermalink={initialPermalink}
                isActive={urlHydrated && activeTab === 'lp'}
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
                isActive={urlHydrated && activeTab === 'execution'}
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
                key={selectedWalletOverride || `wallet-${permalinkKey}`}
                selectedWalletOverride={selectedWalletOverride}
                initialPermalink={initialPermalink}
                isActive={urlHydrated && activeTab === 'wallet'}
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
              TailQuant v12.0 — Institutional Solana DEX Quant &amp; Risk Terminal
            </span>
            <BrandAttribution />
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}
