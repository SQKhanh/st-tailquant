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
import { buildBriefCsvExport, buildBriefMarkdownSummary, type BriefStateView } from './briefExport';
import { BriefSections } from './BriefSections';

interface BriefBffResponse {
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

  const fetchBriefData = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/brief', { signal });
      const json = (await res.json()) as BriefBffResponse;
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);

      const evals = (json.lp.ok && json.lp.data?.evaluations ? json.lp.data.evaluations : []).filter(
        Boolean
      ) as NonNullable<BriefStateView['lpTop']>[];
      const topClean = evals.find((e) => !e.isAnomalyFlagged) ?? evals[0] ?? null;

      setPartialWarnings(json.partialFailures || []);
      setError(null);
      setBrief({
        generatedAt: json.generatedAtIso || new Date().toISOString(),
        slot: json.solanaSlot ?? null,
        basket: json.basket.ok && json.basket.data ? json.basket.data.basket : null,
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
    <div className="min-h-screen bg-tq-bg text-tq-ink print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-3 py-4 sm:px-4 sm:py-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-tq-border pb-3 sm:mb-6 sm:gap-3 sm:pb-4">
          <div className="flex items-start gap-2.5 sm:items-center sm:gap-3">
            <Activity className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400 sm:mt-0 sm:h-6 sm:w-6" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="text-base font-bold text-tq-ink sm:text-xl print:text-black">
                  TailQuant v9.1 — 60s Risk Brief
                </h1>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                  LIVE BFF SNAPSHOT
                </span>
              </div>
              <p className="font-mono-num text-[10px] text-tq-muted sm:text-[11px]">
                Unified BFF Telemetry · Solana Slot {brief.slot ? `#${brief.slot.toLocaleString()}` : '...'} ·{' '}
                {brief.generatedAt ? brief.generatedAt.replace('T', ' ').slice(0, 19) + ' UTC' : 'Syncing...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 print:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={copyMd}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-cyan-500/50 sm:min-h-0 sm:text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-cyan-400" />}
              {copied ? 'Copied MD' : 'Copy MD'}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-emerald-500/50 sm:min-h-0 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-amber-500/50 sm:min-h-0 sm:text-xs"
            >
              <Printer className="h-3.5 w-3.5 text-amber-400" />
              Print PDF
            </button>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-tq-ink hover:border-emerald-500/50 disabled:opacity-50 sm:min-h-0 sm:text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              href="/methodology"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1.5 text-[11px] text-cyan-300 sm:min-h-0 sm:text-xs"
            >
              <BookOpen className="h-3.5 w-3.5" /> Formulas
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 sm:min-h-0 sm:text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Terminal
            </Link>
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={handleManualRefresh} />}
        {partialWarnings.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
            Partial upstream timeout handled gracefully ({partialWarnings.join(', ')}). Remaining telemetry live.
          </div>
        )}

        <BriefSections brief={brief} loading={loading} />
        <footer className="mt-6 border-t border-tq-border pt-4">
          <BrandAttribution />
        </footer>
      </div>
    </div>
  );
}
