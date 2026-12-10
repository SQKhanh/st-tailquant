'use client';

import React, { useId, useMemo, useState } from 'react';
import { RotateCcw, Sliders } from 'lucide-react';
import { QuantTooltip } from '@/components/ui/QuantTooltip';
import { computeCustomPortfolioStress } from '@/domain/portfolio/rollup';
import type { WalletRiskReport } from '@/domain/portfolio/types';
import { fmtNegUsd, fmtPct, fmtUsd } from '@/domain/shared/format';

export function CustomStressPanel({
  report,
  title = 'Interactive Monotonic Custom Stress Simulator',
}: {
  report: WalletRiskReport;
  title?: string;
}) {
  const uid = useId();
  const solSliderId = `${uid}-stress-sol`;
  const freezeSliderId = `${uid}-stress-freeze`;
  const depegSliderId = `${uid}-stress-depeg`;
  const [solShockPct, setSolShockPct] = useState(-30);
  const [freezeMultiplier, setFreezeMultiplier] = useState(2);
  const [stableDepegPct, setStableDepegPct] = useState(0);

  const outcome = useMemo(
    () =>
      computeCustomPortfolioStress(report, {
        solShockPct,
        freezeMultiplier,
        stableDepegPct,
      }),
    [report, solShockPct, freezeMultiplier, stableDepegPct]
  );

  return (
    <div className="min-w-0 rounded-md border border-tq-border bg-tq-surface p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-tq-accent" />
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-tq-ink">
            {title}
            <QuantTooltip
              label="Monotonic Exit-Depth Stress Law"
              summary="Simulates any joint SOL shock (-80%..+50%), AMM depth freeze (1x..5x), and stablecoin depeg (0%..-15%) on all valued holdings up to 150 tokens using exact exit-haircut monotonicity."
              formula="Post = Σ NonStable · (1 + β·Shock) · (1 − min(0.95, F·BaseImpact)) + Σ Stable · (1 + Depeg)"
            />
          </h3>
        </div>

        <button
          type="button"
          onClick={() => {
            setSolShockPct(0);
            setFreezeMultiplier(1);
            setStableDepegPct(0);
          }}
          className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-medium text-tq-muted hover:text-tq-ink lg:min-h-0"
        >
          <RotateCcw className="h-3 w-3" />
          Zero Shock (0% / 1x / 0%)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-4">
          <label
            htmlFor={solSliderId}
            className="mb-1 flex items-center justify-between text-[11px] text-tq-muted"
          >
            <span>SOL Shock %</span>
            <span className="tnum font-semibold text-tq-ink">
              {solShockPct >= 0 ? `+${solShockPct}%` : `${solShockPct}%`}
            </span>
          </label>
          <input
            id={solSliderId}
            type="range"
            min={-80}
            max={50}
            step={5}
            value={solShockPct}
            onChange={(e) => setSolShockPct(Number(e.target.value))}
            style={{ accentColor: 'var(--tq-info)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
          <div className="mt-0.5 flex justify-between tnum text-[10px] text-tq-muted">
            <span>-80%</span>
            <span>0%</span>
            <span>+50%</span>
          </div>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor={freezeSliderId}
            className="mb-1 flex items-center justify-between text-[11px] text-tq-muted"
          >
            <span>Liquidity Freeze</span>
            <span className="tnum font-semibold text-tq-warn">
              {freezeMultiplier.toFixed(1)}x Impact
            </span>
          </label>
          <input
            id={freezeSliderId}
            type="range"
            min={1}
            max={5}
            step={0.5}
            value={freezeMultiplier}
            onChange={(e) => setFreezeMultiplier(Number(e.target.value))}
            style={{ accentColor: 'var(--tq-warn)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
          <div className="mt-0.5 flex justify-between tnum text-[10px] text-tq-muted">
            <span>1.0x Base</span>
            <span>3.0x</span>
            <span>5.0x Crisis</span>
          </div>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor={depegSliderId}
            className="mb-1 flex items-center justify-between text-[11px] text-tq-muted"
          >
            <span>Stablecoin Depeg %</span>
            <span className="tnum font-semibold text-tq-neg">
              {stableDepegPct}%
            </span>
          </label>
          <input
            id={depegSliderId}
            type="range"
            min={-15}
            max={0}
            step={1}
            value={stableDepegPct}
            onChange={(e) => setStableDepegPct(Number(e.target.value))}
            style={{ accentColor: 'var(--tq-neg)' }}
            className="h-11 min-h-[44px] w-full cursor-pointer lg:h-auto lg:min-h-0"
          />
          <div className="mt-0.5 flex justify-between tnum text-[10px] text-tq-muted">
            <span>-15% Depeg</span>
            <span>-5%</span>
            <span>0% Peg</span>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 tnum md:grid-cols-4">
        <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
          <div className="text-[11px] font-medium text-tq-muted">Post-Stress Exit</div>
          <div className="mt-0.5 text-sm font-semibold text-tq-ink">
            {fmtUsd(outcome.postShockUsd)}
          </div>
        </div>
        <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
          <div className="text-[11px] font-medium text-tq-muted">Net vs Paper NAV</div>
          <div
            className={`mt-0.5 text-sm font-semibold ${
              outcome.pnlVsPaperUsd >= 0 ? 'text-tq-pos' : 'text-tq-neg'
            }`}
          >
            {outcome.pnlVsPaperUsd >= 0 ? '+' : ''}
            {fmtUsd(outcome.pnlVsPaperUsd)} ({fmtPct(outcome.pnlVsPaperPct)})
          </div>
        </div>
        <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
          <div className="text-[11px] font-medium text-tq-muted">Drawdown vs True Exit</div>
          <div className="mt-0.5 text-sm font-semibold text-tq-neg">
            {fmtNegUsd(outcome.drawdownVsExitUsd)} ({outcome.drawdownVsExitPct.toFixed(1)}%)
          </div>
        </div>
        <div className="rounded border border-tq-border bg-tq-surface-alt p-2.5">
          <div className="text-[11px] font-medium text-tq-muted">Frozen Exit Haircut</div>
          <div className="mt-0.5 text-sm font-semibold text-tq-warn">
            {fmtNegUsd(outcome.thinExitHaircutUsd)}
          </div>
        </div>
      </div>
    </div>
  );
}
