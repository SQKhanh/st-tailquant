import { describe, expect, it } from 'vitest';
import {
  computeDynamicSlippageBps,
  runBacktest,
  runBasketBacktest,
  sortAndCleanOhlcv,
} from './backtest';
import {
  buildIlCurve,
  clmmEfficiencyMultiplier,
  clmmImpermanentLoss,
  computeRealizedVolatility,
  cpmmImpermanentLoss,
  evaluateLpPools,
  expectedHorizonImpermanentLoss,
} from './lp-math';
import {
  analyzeTradeFlow,
  computeExecutionSlippageBps,
  computeHiddenCostUsd,
  recommendTwapSplits,
} from './execution';
import { buildWalletRiskReport, computeHhi, getConcentrationRegime } from './wallet-risk';
import type { OhlcvBar, SolanaPoolSummary } from './types';

function makeSineBars(count: number, basePrice = 100, amp = 12, startTs = 1796000000): OhlcvBar[] {
  const bars: OhlcvBar[] = [];
  for (let i = 0; i < count; i++) {
    const prev = basePrice + amp * Math.sin((i - 1) * 0.35);
    const close = basePrice + amp * Math.sin(i * 0.35) + i * 0.08;
    const open = i === 0 ? basePrice : prev;
    const high = Math.max(open, close) * 1.015;
    const low = Math.min(open, close) * 0.985;
    bars.push({
      timestamp: startTs + i * 3600,
      open,
      high,
      low,
      close,
      volume: 10_000 + (i % 7 === 0 ? 25_000 : 2_000),
    });
  }
  return bars;
}

function makeCrashBars(count: number, startPrice = 1.0, startTs = 1796000000): OhlcvBar[] {
  const bars: OhlcvBar[] = [];
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const open = price;
    // Slight early bounce then -75% crash
    price = i < 12 ? price * 1.02 : price * 0.96;
    bars.push({
      timestamp: startTs + i * 3600,
      open,
      high: Math.max(open, price) * 1.01,
      low: Math.min(open, price) * 0.98,
      close: price,
      volume: 5000,
    });
  }
  return bars;
}

describe('DEX Backtester & Survivorship-Bias Engine', () => {
  it('sorts unsorted descending OHLCV bars chronologically', () => {
    const bars = makeSineBars(10);
    const reversed = [...bars].reverse();
    const cleaned = sortAndCleanOhlcv(reversed);
    expect(cleaned[0].timestamp).toBeLessThan(cleaned[9].timestamp);
    expect(cleaned.length).toBe(10);
  });

  it('satisfies exact PnL accounting identity Gross - Fee - Slippage = Net', () => {
    const bars = makeSineBars(96);
    const res = runBacktest('pool1', 'SOL/USDC', bars, {
      strategy: 'ema_breakout',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 25,
      stopLossPct: 8,
      poolReserveUsd: 250_000,
    });

    expect(res.tradeCount).toBeGreaterThan(0);
    expect(res.feeDragUsd).toBeGreaterThan(0);
    expect(res.slippageDragUsd).toBeGreaterThan(0);
    expect(res.totalCostDragUsd).toBeCloseTo(res.feeDragUsd + res.slippageDragUsd, 6);
    expect(res.netPnlUsd).toBeCloseTo(res.grossPnlUsd - res.totalCostDragUsd, 6);
    expect(res.maxDrawdownPct).toBeGreaterThanOrEqual(0);
  });

  it('scales dynamic slippage sharply higher on thin long-tail pools', () => {
    const deepSlip = computeDynamicSlippageBps(5_000, 10_000_000);
    const thinSlip = computeDynamicSlippageBps(5_000, 20_000);
    expect(thinSlip).toBeGreaterThan(deepSlip * 100);
  });

  it('exposes survivorship bias gap when mixing distressed pools with survivors', () => {
    const goodPool: SolanaPoolSummary = {
      address: 'good',
      name: 'SOL / USDC',
      dex: 'orca',
      baseMint: 'a',
      quoteMint: 'b',
      baseSymbol: 'SOL',
      quoteSymbol: 'USDC',
      basePriceUsd: 60,
      quotePriceUsd: 1,
      reserveUsd: 10_000_000,
      volume24hUsd: 25_000_000,
      volume1hUsd: 1_000_000,
      priceChange24hPct: 4,
      priceChange1hPct: 0.5,
      buys24h: 1000,
      sells24h: 900,
      poolCreatedAt: null,
      feeTierBps: 4,
      isAnomalyFlagged: false,
      category: 'bluechip',
    };
    const deadPool: SolanaPoolSummary = {
      ...goodPool,
      address: 'dead',
      name: 'RUGCOIN / SOL',
      dex: 'pumpswap',
      reserveUsd: 4_500,
      volume24hUsd: 1_200,
      feeTierBps: 25,
      category: 'new_longtail',
    };

    const basket = runBasketBacktest(
      [
        { pool: goodPool, bars: makeSineBars(60, 50, 8) },
        { pool: deadPool, bars: makeCrashBars(24, 1.0) },
      ],
      {
        strategy: 'zscore_reversion',
        capitalUsd: 10_000,
        positionPct: 50,
        feeBps: 0,
        stopLossPct: 12,
      }
    );

    expect(basket.poolCount).toBe(2);
    expect(basket.distressedCount).toBe(1);
    expect(basket.distressedRatePct).toBeCloseTo(50, 4);
    expect(basket.survivorOnlyNetReturnPct).toBeGreaterThan(basket.unbiasedNetReturnPct);
    expect(basket.survivorshipBiasGapPct).toBeGreaterThan(0);
    // Right-aligned curve must match unbiasedNetReturnPct identically on final bar
    const finalPt = basket.combinedEquityCurve[basket.combinedEquityCurve.length - 1];
    expect(basket.combinedEquityCurve.length).toBe(60);
    expect(finalPt.unbiasedNetEquity).toBeCloseTo(
      10_000 * (1 + basket.unbiasedNetReturnPct / 100),
      4
    );
  });
});

describe('LP Impermanent Loss & Realized Volatility Math', () => {
  it('computes exact CPMM IL at 2x price move (-5.7191%) and 1x (0%)', () => {
    expect(cpmmImpermanentLoss(1)).toBeCloseTo(0, 10);
    // 2*sqrt(2)/3 - 1 = -0.05719095841907549
    expect(cpmmImpermanentLoss(2)).toBeCloseTo(-0.0571909584, 8);
    expect(cpmmImpermanentLoss(0.5)).toBeCloseTo(-0.0571909584, 8);
    expect(cpmmImpermanentLoss(4)).toBeCloseTo(-0.2, 10); // 4/5 - 1 = -20%
  });

  it('amplifies CLMM IL relative to CPMM when tight range is breached', () => {
    const cpmm = cpmmImpermanentLoss(1.5);
    const clmmTight = clmmImpermanentLoss(1.5, 0.85, 1.15);
    const clmmWide = clmmImpermanentLoss(1.5, 0.01, 100);
    expect(clmmTight).toBeLessThan(cpmm);
    expect(clmmWide).toBeCloseTo(cpmm, 1);
    expect(clmmEfficiencyMultiplier(0.85, 1.15)).toBeGreaterThan(4);
  });

  it('computes realized volatility and builds monotonic expected IL', () => {
    const bars = makeSineBars(168, 60, 5);
    const vol = computeRealizedVolatility(bars);
    expect(vol.annualizedVol).toBeGreaterThan(0.1);
    expect(vol.annualizedVol).toBeLessThan(5.0);

    const lowVolExp = expectedHorizonImpermanentLoss(0.3, 30, 0.85, 1.18);
    const highVolExp = expectedHorizonImpermanentLoss(1.2, 30, 0.85, 1.18);
    expect(highVolExp.expectedCpmmIlPct).toBeLessThan(lowVolExp.expectedCpmmIlPct);
    expect(highVolExp.timeInRangeProbPct).toBeLessThan(lowVolExp.timeInRangeProbPct);

    const curve = buildIlCurve(0.8, 1.25);
    expect(curve.length).toBeGreaterThan(10);
    const atOne = curve.find((p) => p.priceRatio === 1.0);
    expect(atOne?.cpmmIlPct).toBeCloseTo(0, 8);
    expect(atOne?.clmmIlPct).toBeCloseTo(0, 8);
  });

  it('evaluates pool fee APR vs IL edge accurately', () => {
    const pools: SolanaPoolSummary[] = [
      {
        address: 'p1',
        name: 'SOL / USDC',
        dex: 'orca',
        baseMint: 's',
        quoteMint: 'u',
        baseSymbol: 'SOL',
        quoteSymbol: 'USDC',
        basePriceUsd: 60,
        quotePriceUsd: 1,
        reserveUsd: 10_000_000,
        volume24hUsd: 50_000_000,
        volume1hUsd: 2_000_000,
        priceChange24hPct: 1,
        priceChange1hPct: 0.1,
        buys24h: 1000,
        sells24h: 1000,
        poolCreatedAt: null,
        feeTierBps: 4,
        isAnomalyFlagged: false,
      },
    ];
    const evals = evaluateLpPools(pools, 0.6, 10_000, 30, 0.85, 1.18);
    // 50M * 0.0004 / 10M * 365 = 73% full-range APR
    expect(evals[0].fullRangeFeeAprPct).toBeCloseTo(73, 1);
    expect(evals[0].expectedClmmIlHorizonPct).toBeLessThan(0);
  });
});

describe('Execution Slippage, Microstructure & Wallet HHI', () => {
  it('computes exact execution slippage bps & TWAP split recommendation', () => {
    // Reference = $60.00, effective fill = $59.40 -> 100 bps shortfall
    const bps = computeExecutionSlippageBps(59.4, 60.0);
    expect(bps).toBeCloseTo(100, 6);
    expect(computeHiddenCostUsd(25_000, bps)).toBeCloseTo(250, 6);

    const twap = recommendTwapSplits(
      [
        {
          orderUsd: 100,
          inputAmountUi: 100,
          expectedOutUi: 1.66,
          jupiterOutUi: 1.659,
          effectivePrice: 60.27,
          referencePrice: 60.3,
          slippageBps: 5,
          hiddenCostUsd: 0.05,
          jupiterPriceImpactPct: 0.01,
          routeLabels: ['Orca'],
        },
        {
          orderUsd: 1000,
          inputAmountUi: 1000,
          expectedOutUi: 16.58,
          jupiterOutUi: 16.55,
          effectivePrice: 60.42,
          referencePrice: 60.3,
          slippageBps: 18,
          hiddenCostUsd: 1.8,
          jupiterPriceImpactPct: 0.12,
          routeLabels: ['Orca'],
        },
        {
          orderUsd: 25000,
          inputAmountUi: 25000,
          expectedOutUi: 414.59,
          jupiterOutUi: 408.0,
          effectivePrice: 61.27,
          referencePrice: 60.3,
          slippageBps: 159,
          hiddenCostUsd: 397.5,
          jupiterPriceImpactPct: 1.5,
          routeLabels: ['Orca', 'Raydium'],
        },
      ],
      25_000,
      25
    );
    expect(twap.optimalSlices).toBe(25);
    expect(twap.estimatedSavedUsd).toBeGreaterThan(300);
  });

  it('aggregates 300-trade microstructure flow correctly', () => {
    const flow = analyzeTradeFlow([
      {
        txHash: '1',
        timestamp: '2026-12-09T10:00:00Z',
        trader: 'A',
        kind: 'buy',
        volumeUsd: 8000,
        priceUsd: 60.5,
        isAnomalous: false,
      },
      {
        txHash: '2',
        timestamp: '2026-12-09T10:01:00Z',
        trader: 'B',
        kind: 'sell',
        volumeUsd: 2000,
        priceUsd: 60.0,
        isAnomalous: false,
      },
    ]);
    expect(flow.buyVolumeUsd).toBe(8000);
    expect(flow.sellVolumeUsd).toBe(2000);
    expect(flow.orderFlowImbalance).toBeCloseTo(0.6, 5);
    expect(flow.whaleSharePct).toBeCloseTo(80, 5);
    expect(flow.vwapSpreadBps).toBeGreaterThan(0);
  });

  it('computes exact HHI index and wallet risk buckets', () => {
    expect(computeHhi([100])).toBeCloseTo(10_000, 6);
    expect(computeHhi([25, 25, 25, 25])).toBeCloseTo(2_500, 6);
    expect(getConcentrationRegime(1200)).toBe('DIVERSIFIED');
    expect(getConcentrationRegime(6500)).toBe('CRITICAL');

    const report = buildWalletRiskReport('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', 10, [
      {
        mint: 'So11111111111111111111111111111111111111112',
        symbol: 'SOL',
        name: 'Wrapped SOL',
        uiAmount: 10,
        priceUsd: 60,
        poolReserveUsd: 15_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      {
        mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        symbol: 'USDC',
        name: 'USD Coin',
        uiAmount: 400,
        priceUsd: 1,
        poolReserveUsd: 50_000_000,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
      },
      {
        mint: 'ThinToken1111111111111111111111111111111111',
        symbol: 'MEME',
        name: 'Micro Memecoin',
        uiAmount: 1000,
        priceUsd: 1,
        poolReserveUsd: 8000, // 1000 / 8000 = 12.5% -> THIN_EXIT
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);

    // Values: 600, 400, 1000 => Total = 2000 => weights: 30%, 20%, 50% => HHI = 900+400+2500 = 3800
    expect(report.totalValueUsd).toBeCloseTo(2000, 4);
    expect(report.hhiIndex).toBeCloseTo(3800, 4);
    expect(report.concentrationRegime).toBe('CONCENTRATED');
    expect(report.thinExitCount).toBe(1);
    expect(report.buckets.solPct).toBeCloseTo(30, 4);
    expect(report.buckets.stablePct).toBeCloseTo(20, 4);
    expect(report.buckets.longTailPct).toBeCloseTo(50, 4);

    const usdcHolding = report.holdings.find((h) => h.symbol === 'USDC');
    expect(usdcHolding?.bucket).toBe('STABLE');
    expect(usdcHolding?.exitImpactPct).toBeNull();
    expect(usdcHolding?.liquidityFlag).toBe('SETTLEMENT');
  });

  it('caps trade notional at 10% of pool reserve on thin long-tail pools', () => {
    const bars = makeSineBars(96);
    const thinRes = runBacktest('thin', 'THIN / SOL', bars, {
      strategy: 'ema_breakout',
      capitalUsd: 100_000,
      positionPct: 50,
      feeBps: 25,
      stopLossPct: 8,
      poolReserveUsd: 10_000, // 10% cap = $1,000 max per trade vs $50,000 unconstrained
    });
    expect(thinRes.tradeCount).toBeGreaterThan(0);
    for (const t of thinRes.trades) {
      expect(t.sizeUsd).toBeLessThanOrEqual(1_000 + 1e-6);
    }
  });
});
