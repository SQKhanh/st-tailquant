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
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { readDeskSnapshot } from '@/features/shared/briefSnapshot';
import { safeFetchJson } from '@/features/shared/fetchClient';
import { buildBriefCsvExport, buildBriefMarkdownSummary, type BriefStateView } from './briefExport';
import { BriefSections } from './BriefSections';

interface BriefBffResponse {
  stale?: boolean;
  generatedAtIso: string;
  solanaSlot: number | null;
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
    data?: {
      report: BriefStateView['wallet'];
      stressScenarios: BriefStateView['walletStress'];
    };
    error?: string;
  };
  partialFailures?: string[];
  error?: string;
}

export function BriefReportView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [brief, setBrief] = useState<BriefStateView>({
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
  });

  const [returnUrl, setReturnUrl] = useState('/');
  const [pinned, setPinned] = useState(false);
  const fetchBriefData = useCallback(async (signal?: AbortSignal) => {
    const handoff = readDeskSnapshot();
    const snapshot = handoff?.basket;
    setReturnUrl('/' + (handoff?.search ?? ''));
    setPinned(Boolean(snapshot));
    if (snapshot) setBrief(prev => ({ ...prev, basket: snapshot }));
    try {
      const json = await safeFetchJson<BriefBffResponse>('/api/brief', { signal });

      const evals = (json.lp.ok && json.lp.data?.evaluations ? json.lp.data.evaluations : []).filter(
        Boolean
      ) as NonNullable<BriefStateView['lpTop']>[];
      const topClean = evals.find((e) => !e.isAnomalyFlagged) ?? evals[0] ?? null;

      if (signal?.aborted) return;
      const warnings = (json.partialFailures || []).filter(x => !snapshot || !x.startsWith('basket'));
      if (json.stale) warnings.push('cached data');
      setPartialWarnings(warnings);
      setError(null);
      setBrief({
        generatedAt: json.generatedAtIso || new Date().toISOString(),
        slot: json.solanaSlot ?? null,
        basket: snapshot ?? (json.basket.ok && json.basket.data ? json.basket.data.basket : null),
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
        wallet: json.wallet.ok && json.wallet.data ? json.wallet.data.report : null,
        walletStress: json.wallet.ok && json.wallet.data ? json.wallet.data.stressScenarios || [] : [],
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

  const copyMd = () => {
    void navigator.clipboard.writeText(buildBriefMarkdownSummary(brief));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const exportCsv = () => {
    const blob = new Blob([buildBriefCsvExport(brief)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailquant-executive-brief-${brief.generatedAt.slice(0, 10)}.csv`;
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
                  {pinned ? 'Backtest held fixed' : 'Default scenarios'}
                </span>
              </div>
              <p className="tnum text-[10px] text-tq-muted sm:text-[11px]">
                Solana slot {brief.slot ? `#${brief.slot.toLocaleString()}` : '...'} ·{' '}
                {brief.generatedAt ? brief.generatedAt.replace('T', ' ').slice(0, 19) + ' UTC' : 'Syncing...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 print:hidden">
            <ThemeToggle />
            <button
              type="button"
              disabled={loading} onClick={copyMd}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-tq-pos" /> : <Copy className="h-3.5 w-3.5 text-tq-info" />}
              {copied ? 'Copied MD' : 'Copy MD'}
            </button>
            <button
              type="button"
              disabled={loading} onClick={exportCsv}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-tq-accent lg:min-h-0 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5 text-tq-pos" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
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

        {error && <ErrorBanner message={error} onRetry={handleManualRefresh} />}
        {partialWarnings.length > 0 && (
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
