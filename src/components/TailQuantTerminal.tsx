'use client';

import React, { useEffect, useRef, useState } from 'react';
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
import { ShortcutHelpModal } from '@/components/ui/ShortcutHelpModal';
import { MarketPulseRibbon } from '@/components/MarketPulseRibbon';
import {
  parsePermalinkSearchParams,
  type TailQuantPermalinkState,
} from '@/domain/shared/permalink';
import { BacktesterTab } from '@/features/backtester/BacktesterTab';
import { ExecutionTab } from '@/features/execution/ExecutionTab';
import { LpPlannerTab } from '@/features/lp/LpPlannerTab';
import {
  dispatchDeskCommand,
  setClientTelemetryMeta,
  useDeskSyncListener,
} from '@/features/shared/deskCommands';
import { safeFetchJson } from '@/features/shared/fetchClient';
import { WalletRiskTab } from '@/features/wallet/WalletRiskTab';

export function TailQuantTerminal() {
  const [activeTab, setActiveTab] = useState<DeskTabId>('backtester');
  const activeTabRef = useRef<DeskTabId>('backtester');
  const [visitedTabs, setVisitedTabs] = useState<Record<DeskTabId, boolean>>({
    backtester: true,
    lp: false,
    execution: false,
    wallet: false,
  });
  const [selectedPoolOverride, setSelectedPoolOverride] = useState<string | null>(null);
  const [lpTarget, setLpTarget] = useState({ mint: '', id: 0 });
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
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [lastSyncedAtMs, setLastSyncedAtMs] = useState<number>(() => Date.now());

  const selectTab = (tab: DeskTabId) => {
    if (activeTabRef.current !== tab) window.scrollTo({ top: 0, behavior: 'instant' });
    activeTabRef.current = tab;
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

  useDeskSyncListener((ts) => setLastSyncedAtMs(ts));

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    const t = setTimeout(() => {
      const parsed = parsePermalinkSearchParams(window.location.search);
      const hasParams = Object.keys(parsed).length > 0;
      if (hasParams) {
        setInitialPermalink(parsed);
        setPermalinkKey(window.location.search || 'qs');
      }
      if (parsed.tab === 'backtester' && parsed.pool) setSelectedPoolOverride(parsed.pool);
      if (parsed.tab === 'lp' && parsed.mint) setLpTarget({ mint: parsed.mint, id: 1 });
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
      if (parsed.tab) selectTab(parsed.tab);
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
        setClientTelemetryMeta({
          commitSha: json.commitSha,
          solanaSlot: json.services?.solanaRpc?.slot ?? null,
        });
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

  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      dispatchDeskCommand(activeTabRef.current, 'refresh');
    }, 30_000);
    return () => clearInterval(id);
  }, [autoRefreshEnabled]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShortcutHelpOpen(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;

      if (e.key === '1') selectTab('backtester');
      else if (e.key === '2') selectTab('lp');
      else if (e.key === '3') selectTab('execution');
      else if (e.key === '4') selectTab('wallet');
      else if (e.key === '/') {
        e.preventDefault();
        e.stopPropagation();
        dispatchDeskCommand(activeTabRef.current, 'focus');
      } else if (e.key === 'r' || e.key === 'R') {
        dispatchDeskCommand(activeTabRef.current, 'refresh');
      } else if (e.key === 'e' || e.key === 'E') {
        dispatchDeskCommand(activeTabRef.current, 'export');
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutHelpOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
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

        <MarketPulseRibbon
          activeTab={activeTab}
          health={health}
          lastSyncedAtMs={lastSyncedAtMs}
          autoRefreshEnabled={autoRefreshEnabled}
          onToggleAutoRefresh={() => setAutoRefreshEnabled((v) => !v)}
          onRefreshActiveDesk={() => dispatchDeskCommand(activeTab, 'refresh')}
          onOpenShortcuts={() => setShortcutHelpOpen(true)}
          onQuickJumpAsset={(mint, pool) => routeToExecution(mint, { pool, direction: 'buy' })}
        />

        {tourStepIdx !== null && (
          <GuidedWalkthroughBanner
            stepIdx={tourStepIdx}
            onSelectStep={jumpToTourStep}
            onClose={() => setTourStepIdx(null)}
          />
        )}

        <main className="mx-auto w-full min-w-0 max-w-[1440px] overflow-x-clip px-2.5 py-2.5 sm:px-4 sm:py-3">

          <div className={activeTab === 'backtester' ? 'min-w-0' : 'hidden'}>
            <BacktesterTab
              key={selectedPoolOverride || `bt-${permalinkKey}`}
              selectedPoolOverride={selectedPoolOverride}
              initialPermalink={initialPermalink}
              isActive={urlHydrated && activeTab === 'backtester'}
              onInspectLp={(mint) => {
                setLpTarget(prev => ({ mint, id: prev.id + 1 }));
                selectTab('lp');
              }}
              onAuditExecution={(mint, pool) => routeToExecution(mint, { pool, direction: 'buy' })}
            />
          </div>
          {visitedTabs.lp && (
            <div className={activeTab === 'lp' ? 'min-w-0' : 'hidden'}>
              <LpPlannerTab
                key={`lp-${permalinkKey}-${lpTarget.id}`}
                selectedMintOverride={lpTarget.mint}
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

        <ShortcutHelpModal open={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />

        <footer className="border-t border-tq-border bg-tq-surface-alt py-3.5 text-xs text-tq-muted">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="tnum text-[11px] font-medium text-tq-ink">
              TailQuant v13.2 — Institutional Solana DEX Quant &amp; Risk Workstation
            </span>
            <BrandAttribution />
          </div>
        </footer>
      </div>
    </QuantTooltipGroup>
  );
}
