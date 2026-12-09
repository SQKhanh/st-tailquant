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
              title: '1/4 · Survivorship-Bias-Free Backtester & VaR',
              description:
                'Every PnL card exposes Gross vs Fee + Dynamic Slippage Drag, 95% VaR & 99% CVaR on real CoinGecko OHLCV. Toggle "Basket (6 Live Pools)" to expose survivorship bias across distressed pools.',
              side: 'bottom',
              align: 'start',
              onNextClick: () => switchAndStep('lp', 'next', d),
            },
          },
          {
            element: '[data-tour="lp-shock"]',
            popover: {
              title: '2/4 · Concentrated LP Lab & Shock Simulator',
              description:
                'Drag the live Spot Price-Shock slider to compare 50/50 HODL vs Full-Range CPMM vs Concentrated CLMM [Pa, Pb] in real time, grounded in 168h realized volatility and Top-10 Whale control.',
              side: 'bottom',
              align: 'start',
              onPrevClick: () => switchAndStep('backtester', 'prev', d),
              onNextClick: () => switchAndStep('execution', 'next', d),
            },
          },
          {
            element: '[data-tour="execution-ladder"]',
            popover: {
              title: '3/4 · Jupiter Exit Ladder, Perp Basis & RWAs',
              description:
                'Separates Cross-Venue Basis from Size-Induced Market Impact. Compare 1-clip vs 5/10/25-clip TWAP splits using live Jupiter quotes, inspect global Perp Funding & Solana xStocks arbitrage below.',
              side: 'top',
              align: 'start',
              onPrevClick: () => switchAndStep('lp', 'prev', d),
              onNextClick: () => switchAndStep('wallet', 'next', d),
            },
          },
          {
            element: '[data-tour="wallet-stress"]',
            popover: {
              title: '4/4 · Empirical 30d Beta Wallet Stress & Blinks',
              description:
                'Measures real 30-day OLS Beta vs SOL from CoinGecko daily OHLCV across live Solana RPC holdings, runs correlated crash stress scenarios, and builds executable Solana Blink swap transactions below.',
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
