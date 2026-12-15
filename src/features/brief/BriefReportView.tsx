'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Download,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { BrandAttribution } from '@/components/ui/BrandAttribution';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { readWallet, type WalletObservation } from '@/domain/portfolio/coverage';
import { briefSlot, pastUtc } from '@/domain/shared/slot';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { briefBasket, briefSources, readDeskSnapshot } from '@/features/shared/briefSnapshot';
import { safeFetchJson } from '@/features/shared/fetchClient';
import { buildBriefCsvExport, buildBriefMarkdownSummary, type BriefStateView } from './briefExport';
import { BriefSections } from './BriefSections';

interface BriefBffResponse {
  stale?: boolean;
  generatedAtIso: string;
  solanaSlot: number | null;
  solanaSlotObservedAtIso?: string | null;
  basket: { ok: boolean; data?: { basket: BasketBacktestResult }; error?: string };
  lp: {
    ok: boolean;
    data?: {
      evaluations: BriefStateView['lpTop'][];
      volatility: { annualizedVolPct: number; dailyVolPct: number };
      volEstimators?: BriefStateView['lpVolReport'];
      hedgedCarry?: BriefStateView['lpHedgedCarry'];
    };
    error?: string;
  };
  execution: {
    ok: boolean;
    data?: { tokenizedStocks: BriefStateView['topRwas'] };
    error?: string;
  };
  matrix: {
    ok: boolean;
    data?: { matrix: BriefStateView['matrix'] };
    error?: string;
  };
  wallet: {
    ok: boolean;
    data?: WalletObservation & {
      stale?: boolean;
      report: BriefStateView['wallet'];
      stressScenarios: BriefStateView['walletStress'];
    };
    error?: string;
  };
  partialFailures?: string[];
  error?: string;
}

const emptyBrief: BriefStateView = {
  generatedAt: '',
  slot: null,
  basket: null,
  lpTop: null,
  lpVolPct: 0,
  lpDailyVolPct: 0,
  lpVolReport: null,
  lpHedgedCarry: null,
  matrix: null,
  topRwas: [],
  wallet: null,
  walletStress: [],
};

export function BriefReportView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [brief, setBrief] = useState<BriefStateView>(emptyBrief);

  const [returnUrl, setReturnUrl] = useState('/');
  const pinned = brief.origin === 'held';
  const partialWarnings = brief.warnings ?? [];
  const basketOnly = pinned && Boolean(brief.basket) && (loading || Boolean(error));
  const rpc = briefSlot(brief.slot, brief.slotObservedAtIso, brief.generatedAt);
  const canExport = basketOnly || !loading && !error &&
    Boolean(brief.basket || brief.matrix || brief.lpTop || brief.wallet || brief.topRwas.length);
  const fetchBriefData = useCallback(async (signal?: AbortSignal) => {
    const handoff = readDeskSnapshot();
    setCopyError(false);
    setCopied(false);
    setReturnUrl('/' + (handoff.search ?? ''));
    setBrief({ ...emptyBrief, origin: handoff.origin, basket: briefBasket(handoff) });
    try {
      const endpoint = handoff.origin === 'default' ? '/api/brief' : '/api/brief?basket=omit';
      const json = await safeFetchJson<BriefBffResponse>(endpoint, { signal });

      const evals = (json.lp.ok && json.lp.data?.evaluations ? json.lp.data.evaluations : []).filter(
        Boolean
      ) as NonNullable<BriefStateView['lpTop']>[];
      const topClean = evals.find((e) => !e.isAnomalyFlagged) ?? evals[0] ?? null;

      if (signal?.aborted) return;
      const basket = briefBasket(handoff, json.basket.ok ? json.basket.data?.basket : undefined);
      const warnings = (json.partialFailures || []).filter(x => handoff.origin === 'default' || !x.startsWith('basket'));
      if (basket?.cohortMeta?.partial && !warnings.includes('basket inputs')) warnings.push('basket inputs');
      if (basket?.cohortMeta?.stale) warnings.push('stale basket');
      if (json.stale) warnings.push('cached server data');
      const source = json.wallet?.data;
      const wallet = readWallet(source && {
        ...source, report: json.wallet?.ok === true ? source.report : null, stale: source.stale || json.stale,
      });
      if (['partial', 'unavailable'].includes(wallet.coverage.status) && !warnings.some(x => x.startsWith('wallet'))) {
        warnings.push('wallet coverage');
      }
      const receipt = briefSlot(json.solanaSlot, json.solanaSlotObservedAtIso, json.generatedAtIso);
      setError(null);
      setBrief({
        generatedAt: pastUtc(json.generatedAtIso) ?? '',
        slot: receipt.slot,
        slotObservedAtIso: receipt.at,
        origin: handoff.origin, warnings, basket,
        lpTop: topClean,
        lpVolPct: json.lp.ok && json.lp.data ? json.lp.data.volatility.annualizedVolPct : 0,
        lpDailyVolPct: json.lp.ok && json.lp.data ? json.lp.data.volatility.dailyVolPct : 0,
        lpVolReport: json.lp.ok && json.lp.data ? json.lp.data.volEstimators ?? null : null,
        lpHedgedCarry: json.lp.ok && json.lp.data ? json.lp.data.hedgedCarry ?? null : null,
        matrix: json.matrix.ok && json.matrix.data ? json.matrix.data.matrix : null,
        topRwas:
          json.execution.ok && json.execution.data
            ? json.execution.data.tokenizedStocks.filter((s) => s.premiumBps !== undefined).slice(0, 5)
            : [],
        wallet: wallet.report, walletCoverage: wallet.coverage,
        walletStress: wallet.coverage.status === 'complete' ? source?.stressScenarios ?? [] : [],
      });
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Executive Brief unavailable');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void fetchBriefData(ctrl.signal);
    }, 10);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [fetchBriefData]);

  const handleManualRefresh = () => {
    setLoading(true);
    setError(null);
    void fetchBriefData();
  };

  const exportView = (): BriefStateView => basketOnly
    ? { ...brief, generatedAt: new Date().toISOString(), warnings: ['other markets not included'] }
    : brief;

  const copyMd = async () => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(buildBriefMarkdownSummary(exportView()));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  const exportCsv = () => {
    const view = exportView();
    const blob = new Blob([buildBriefCsvExport(view)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailquant-executive-brief-${view.generatedAt.slice(0, 10) || "undated"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-tq-bg text-tq-ink print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-3 py-4 sm:px-4 sm:py-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-tq-border pb-3 sm:mb-6 sm:gap-3 sm:pb-4">
          <div className="flex items-start gap-2.5 sm:items-center sm:gap-3">
            <Activity className="mt-0.5 h-5 w-5 shrink-0 text-tq-accent sm:mt-0 sm:h-6 sm:w-6" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="font-display text-xl font-bold text-tq-ink-strong sm:text-2xl print:text-black">
                  TailQuant · 60s Risk Brief
                </h1>
                <span className="rounded border border-tq-accent bg-tq-accent-soft px-1.5 py-0.5 tnum text-[10px] font-semibold text-tq-accent">
                  {brief.origin ? briefSources[brief.origin] : 'Loading scenarios'}
                </span>
              </div>
              <p className="tnum mt-1 text-[10px] text-tq-muted [overflow-wrap:anywhere] sm:text-[11px]">
                Solana slot {loading ? '…' : <>{rpc.slot === null ? 'N/A' : '#' + rpc.slot.toLocaleString()} · {rpc.note}</>}
                <span className="block">Report {brief.generatedAt || (loading ? 'Syncing…' : 'time unavailable')}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 print:hidden">
            <ThemeToggle />
            <button
              type="button"
              disabled={!canExport} onClick={copyMd}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-tq-pos" /> : <Copy className="h-3.5 w-3.5 text-tq-info" />}
              {copied ? 'Copied MD' : 'Copy MD'}
            </button>
            <button
              type="button"
              disabled={!canExport} onClick={exportCsv}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5 text-tq-pos" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={!canExport} onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              <Printer className="h-3.5 w-3.5 text-tq-warn" />
              Print PDF
            </button>
            <button
              type="button"
              title={pinned ? "Refresh other markets and keep this backtest" : "Refresh all markets"} onClick={handleManualRefresh}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent disabled:opacity-50 lg:min-h-0 sm:text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              href="/methodology"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-info hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              <BookOpen className="h-3.5 w-3.5" /> Formulas
            </Link>
            <Link
              href={returnUrl}
              className="tq-btn-primary inline-flex min-h-[44px] items-center gap-1 rounded px-3 py-1.5 text-[11px] font-semibold lg:min-h-0 sm:text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Terminal
            </Link>
          </div>
        </div>

        {basketOnly && <p role="status" className="mb-3 text-xs text-tq-muted">The backtest is ready to export. Other markets {loading ? 'are loading' : 'are unavailable'} and not included yet.</p>}
        {copyError && <p role="alert" className="mb-3 text-xs text-tq-warn">Clipboard unavailable. Allow clipboard access or export CSV.</p>}
        {error && <ErrorBanner message={error} onRetry={handleManualRefresh} />}
        {!error && partialWarnings.length > 0 && (
          <div className="mb-4 rounded border border-tq-border border-l-2 border-l-[var(--tq-warn)] bg-tq-surface px-4 py-2 text-xs text-tq-warn">
            Incomplete or cached data for {partialWarnings.join(', ')}. Check sample details before comparing results.
          </div>
        )}

        <BriefSections backtestUrl={pinned ? returnUrl : undefined} brief={brief} loading={loading} />
        <footer className="mt-6 border-t border-tq-border pt-4">
          <BrandAttribution />
        </footer>
      </div>
    </div>
  );
}
