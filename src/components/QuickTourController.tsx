'use client';

import React, { useEffect, useRef } from 'react';
import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { Compass } from 'lucide-react';

export type TourTabId = 'backtester' | 'lp' | 'execution' | 'wallet';

export function QuickTourButton({
  onSelectTab,
}: {
  onSelectTab: (tab: TourTabId) => void;
}) {
  const driverRef = useRef<Driver | null>(null);

  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
    };
  }, []);

  const startTour = () => {
    driverRef.current?.destroy();
    onSelectTab('backtester');

    const switchAndStep = (
      tab: TourTabId,
      direction: 'next' | 'prev',
      instance: Driver
    ) => {
      onSelectTab(tab);
      setTimeout(() => {
        if (direction === 'next') instance.moveNext();
        else instance.movePrevious();
      }, 260);
    };

    setTimeout(() => {
      const d = driver({
        showProgress: true,
        animate: false,
        allowClose: true,
        overlayOpacity: 0.72,
        stagePadding: 6,
        popoverClass: 'tailquant-tour-popover',
        nextBtnText: 'Next →',
        prevBtnText: '← Back',
        doneBtnText: 'Finish Tour',
        steps: [
          {
            element: '[data-tour="backtester-kpi"]',
            popover: {
              title: '1/4 · Dead & Delisted Cohort Backtester',
              description:
                'Every PnL card exposes Gross vs Fee + Slippage Drag, 95% VaR & 99% CVaR on CoinGecko OHLCV. Toggle "Unbiased Cohort (Live + Dead)" to include delisted Solana tokens (status=inactive & include_inactive_source=true).',
              side: 'bottom',
              align: 'start',
              onNextClick: () => switchAndStep('lp', 'next', d),
            },
          },
          {
            element: '[data-tour="lp-shock"]',
            popover: {
              title: '2/4 · Concentrated LP Lab, Breach Prob & Toxic Alert',
              description:
                'Drag the Spot Price-Shock slider (0ms recompute) to expose 100% Toxic Asset Conversion below Pa, lognormal Out-of-Range Breach probability, and post-rebalance net LP edge vs HODL.',
              side: 'bottom',
              align: 'start',
              onPrevClick: () => switchAndStep('backtester', 'prev', d),
              onNextClick: () => switchAndStep('execution', 'next', d),
            },
          },
          {
            element: '[data-tour="execution-ladder"]',
            popover: {
              title: '3/4 · Per-Step Jupiter, Drift Frontier & RWA Sessions',
              description:
                'Queries real Jupiter quotes at every TWAP step (1x/4x/10x/25x), models Almgren-Chriss 90% Price-Drift risk, replays 720 CoinGecko hourly bars, and monitors NYSE/Nasdaq session spread risk on 7 Solana xStocks.',
              side: 'top',
              align: 'start',
              onPrevClick: () => switchAndStep('lp', 'prev', d),
              onNextClick: () => switchAndStep('wallet', 'next', d),
            },
          },
          {
            element: '[data-tour="wallet-stress"]',
            popover: {
              title: '4/4 · Empirical 30d Beta, Wallet PnL & Blinks',
              description:
                'Combines CoinGecko Wallet Analyst Realized/Unrealized PnL, True Exit Value vs Paper Marks, 30d OLS Beta vs SOL crash scenarios, and executable Solana Blinks v2.1.3 swap transactions.',
              side: 'bottom',
              align: 'start',
              onPrevClick: () => switchAndStep('execution', 'prev', d),
            },
          },
        ],
      });
      driverRef.current = d;
      d.drive(0);
    }, 220);
  };

  return (
    <button
      type="button"
      onClick={startTour}
      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
    >
      <Compass className="h-3.5 w-3.5" />
      <span>Quick Tour</span>
    </button>
  );
}
