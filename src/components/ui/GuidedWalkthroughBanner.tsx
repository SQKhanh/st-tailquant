'use client';

import React from 'react';
import { ArrowRight, Compass, X } from 'lucide-react';

export type DeskTabId = 'backtester' | 'lp' | 'execution' | 'wallet';

export interface TourStep {
  tab: DeskTabId;
  title: string;
  body: string;
}

export const DESK_TOUR_STEPS: readonly TourStep[] = [
  {
    tab: 'backtester',
    title: 'Step 1 · Survivorship-Bias Cohort & 60/40 Walk-Forward Audit',
    body: 'Compare equal-weighted returns across live pools + CoinGecko inactive dead tokens, inspect 60/40 In-Sample vs Out-of-Sample Sharpe drift, and verify parameter plateau stability.',
  },
  {
    tab: 'lp',
    title: 'Step 2 · Live Path Replay, 1st-Passage Breach & LVR Check',
    body: 'Measures trailing 168h realized σ, projects dynamic Lower/Upper range bands onto real historical price candles, and halts fee accrual during out-of-range breach shocks.',
  },
  {
    tab: 'execution',
    title: 'Step 3 · Live Jupiter Depth Matrix, Replay & RWA Net Arb',
    body: 'Audits 5 Solana benchmarks side-by-side with 90% Almgren-Chriss drift cones, historical 168h TWAP win rates, and round-trip cost-adjusted tokenized equity spreads.',
  },
  {
    tab: 'wallet',
    title: 'Step 4 · Anti-Spoof Quarantine, 30d Empirical β & Solana Blink',
    body: 'Prioritizes SOL, stables, and high-value tokens ahead of batch limits, quarantines phantom zero-volume airdrops, and builds live Solana Actions unsigned swap transactions.',
  },
];

export function GuidedWalkthroughBanner({
  stepIdx,
  onSelectStep,
  onClose,
}: {
  stepIdx: number;
  onSelectStep: (idx: number) => void;
  onClose: () => void;
}) {
  const step = DESK_TOUR_STEPS[stepIdx] ?? DESK_TOUR_STEPS[0];
  const isLast = stepIdx >= DESK_TOUR_STEPS.length - 1;

  return (
    <div className="border-b border-tq-border border-l-2 border-l-tq-accent bg-tq-surface-alt px-4 py-2">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs">
          <Compass className="mt-0.5 h-4 w-4 shrink-0 text-tq-accent" />
          <div>
            <div className="font-semibold text-tq-ink-strong">{step.title}</div>
            <p className="mt-0.5 max-w-3xl text-[11px] text-tq-muted">{step.body}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (isLast ? onClose() : onSelectStep(stepIdx + 1))}
            className="inline-flex min-h-[44px] items-center gap-1 rounded bg-tq-accent px-3 py-1.5 text-[11px] font-semibold text-black hover:opacity-90 lg:min-h-0 sm:px-2.5 sm:py-1"
          >
            {isLast ? 'Finish Tour' : 'Next Desk'}
            {!isLast && <ArrowRight className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Walkthrough"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-tq-border p-1 text-tq-muted hover:text-tq-ink lg:min-h-0 lg:min-w-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
