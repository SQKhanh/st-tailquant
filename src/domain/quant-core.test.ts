import { describe, expect, it } from 'vitest';
import { classifyCohortPool, runBasketBacktest } from './backtest/basket';
import { compareAllStrategies, runBacktest } from './backtest/engine';
import { computeDynamicSlippageBps, computeTailRiskMetrics } from './backtest/friction';
import { analyzeDerivativesDivergence, analyzeTradeFlow } from './execution/flow-derivatives';
import { buildExitLadder } from './execution/ladder';
import { buildExecutionDepthMatrix } from './execution/matrix';
import { computeExecutionSlippageBps, computeHiddenCostUsd, recommendTwapSplits } from './execution/pacing';
import {
  buildBacktestTradesCsv,
  buildCohortSummaryCsv,
  buildExecutiveBriefCsv,
  buildExecutiveBriefMarkdown,
  escapeCsvCell,
} from './export/serializers';
import { computeOutOfRangeBreachProb, expectedHorizonImpermanentLoss } from './lp/breach-lvr';
import { evaluateLpPools, simulateLpScenario } from './lp/evaluator';
import {
  buildIlCurve,
  clmmEfficiencyMultiplier,
  clmmImpermanentLoss,
  computeBreakevenTurnoverPct,
  computeRealizedVolatility,
  cpmmImpermanentLoss,
} from './lp/math';
import {
  buildWalletRiskReport,
  computeEmpiricalBeta,
  computeHhi,
  getConcentrationRegime,
  prioritizeWalletMintsForPricing,
} from './portfolio/risk-engine';
import { computeWalletStressScenarios } from './portfolio/stress';
import { isPhantomAirdropMark } from './shared/anomaly';
import { fmtNum, fmtPct, fmtUsd } from './shared/format';
import { sortAndCleanOhlcv } from './shared/ohlcv';
import { getUsEquitySessionStatus } from './shared/rwa-session';
import { checkRateLimit, clampNumber, classifyPoolSearchQuery, isValidBase58, resetRateLimitStore, sanitizeErrorMessage } from './shared/security';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';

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
    // 50M * 0.0004 / 10M * 365 = 73% raw fee yield; Orca active baseline (10x) & dilution normalize full-range base to ~7.29%
    expect(evals[0].fullRangeFeeAprPct).toBeCloseTo(7.29, 1);
    expect(evals[0].effectiveRangeFeeAprPct).toBeGreaterThan(evals[0].fullRangeFeeAprPct);
    expect(evals[0].effectiveRangeFeeAprPct).toBeLessThan(120);
    expect(evals[0].expectedClmmIlHorizonPct).toBeLessThan(0);

    const raydiumEvals = evaluateLpPools(
      [{ ...pools[0], dex: 'raydium' }],
      0.6,
      10_000,
      30,
      0.85,
      1.18
    );
    expect(raydiumEvals[0].fullRangeFeeAprPct).toBeCloseTo(72.93, 1);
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

    // Consistency invariant: recommendTwapSplits and buildExitLadder MUST agree 100%
    // even when all tiers exceed 25 bps (zero fabricated safeBps!)
    const flatHighTiers = [
      { orderUsd: 100, inputAmountUi: 100, expectedOutUi: 1, jupiterOutUi: 1, effectivePrice: 1, referencePrice: 1, slippageBps: 264.3, hiddenCostUsd: 2.643, jupiterPriceImpactPct: 0.1, routeLabels: ['Orca'] },
      { orderUsd: 1000, inputAmountUi: 1000, expectedOutUi: 10, jupiterOutUi: 10, effectivePrice: 1, referencePrice: 1, slippageBps: 264.3, hiddenCostUsd: 26.43, jupiterPriceImpactPct: 0.1, routeLabels: ['Orca'] },
      { orderUsd: 5000, inputAmountUi: 5000, expectedOutUi: 50, jupiterOutUi: 50, effectivePrice: 1, referencePrice: 1, slippageBps: 264.5, hiddenCostUsd: 132.25, jupiterPriceImpactPct: 0.1, routeLabels: ['Orca'] },
      { orderUsd: 25000, inputAmountUi: 25000, expectedOutUi: 250, jupiterOutUi: 250, effectivePrice: 1, referencePrice: 1, slippageBps: 264.8, hiddenCostUsd: 662.0, jupiterPriceImpactPct: 0.1, routeLabels: ['Orca'] },
    ];
    const flatTwap = recommendTwapSplits(flatHighTiers, 25_000, 25);
    const { rows: flatLadder } = buildExitLadder(flatHighTiers, 25_000, flatTwap.optimalSlices);
    const matchingRow = flatLadder.find((r) => r.clips === flatTwap.optimalSlices);
    expect(matchingRow).toBeDefined();
    if (matchingRow?.savingsVsSingleClipUsd == null) throw new Error('Expected a quoted reference and a routable split');
    expect(flatTwap.estimatedSavedUsd).toBeCloseTo(matchingRow.savingsVsSingleClipUsd, 6);
    expect(flatTwap.estimatedSavedUsd).toBeCloseTo(1.25, 2); // never $624!

    // Deep liquid market (size impact <= 25 bps across all tiers) -> 1 clip, $0 saved
    const deepTiers = [
      { orderUsd: 100, inputAmountUi: 100, expectedOutUi: 1, jupiterOutUi: 1, effectivePrice: 1, referencePrice: 1, slippageBps: 0, hiddenCostUsd: 0, jupiterPriceImpactPct: 0, routeLabels: ['Orca'] },
      { orderUsd: 25000, inputAmountUi: 25000, expectedOutUi: 250, jupiterOutUi: 250, effectivePrice: 1, referencePrice: 1, slippageBps: 2.5, hiddenCostUsd: 6.25, jupiterPriceImpactPct: 0.02, routeLabels: ['Orca'] },
    ];
    const deepTwap = recommendTwapSplits(deepTiers, 25_000, 25);
    expect(deepTwap.optimalSlices).toBe(1);
    expect(deepTwap.estimatedSavedUsd).toBe(0);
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

describe('v2.0 Quant Stress, VaR/CVaR, LP Scenario & Perp Basis Math', () => {
  it('computes historical 95% VaR and 99% CVaR with CVaR >= VaR invariant', () => {
    const returns = [-0.08, -0.05, -0.03, -0.01, 0.01, 0.02, 0.015, 0.005, -0.02, 0.03, 0.01, -0.005];
    const { var95Pct, cvar99Pct } = computeTailRiskMetrics(returns);
    expect(var95Pct).toBeGreaterThan(4);
    expect(cvar99Pct).toBeGreaterThanOrEqual(var95Pct);

    const bars = makeSineBars(96);
    const benchmarks = compareAllStrategies('pool1', 'SOL/USDC', bars, {
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 10,
      stopLossPct: 8,
      poolReserveUsd: 1_000_000,
      slippageMultiplier: 2,
    });
    expect(benchmarks.length).toBe(6);
    expect(benchmarks[0].netReturnPct).toBeGreaterThanOrEqual(benchmarks[2].netReturnPct);
  });

  it('models LP shock scenario and breakeven daily turnover', () => {
    const scenario = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: 50, // r = 1.5 -> outside [-15%, +20%]
      lowerRatio: 0.85,
      upperRatio: 1.2,
      fullRangeFeeAprPct: 40,
      effectiveRangeFeeAprPct: 240,
      horizonDays: 30,
    });
    expect(scenario.inRange).toBe(false);
    expect(scenario.cpmmIlUsd).toBeLessThan(0);
    expect(scenario.clmmIlUsd).toBeLessThan(scenario.cpmmIlUsd);

    const breakeven = computeBreakevenTurnoverPct(-5, 25, 4, 80, 30);
    // 5% / 30d / (0.0025 * 4 * 0.8) = 0.0016667 / 0.008 = 20.83% daily turnover
    expect(breakeven).toBeCloseTo(20.8333, 2);
  });

  it('analyzes global perp funding & Solana DEX spot-basis divergence', () => {
    const report = analyzeDerivativesDivergence(
      [
        {
          market: 'Binance (Futures)',
          symbol: 'SOLUSDT',
          price: '61.20',
          index: 60.5,
          basis: 1.15,
          funding_rate: 0.03, // 3% 8h? no, 0.03% = 3 bps -> 32.85% ann
          open_interest: 500_000_000,
          volume_24h: 1_000_000_000,
          contract_type: 'perpetual',
        },
        {
          market: 'OKX (Futures)',
          symbol: 'SOL-USDT-SWAP',
          price: '61.10',
          index: 60.5,
          basis: 0.99,
          funding_rate: 0.025,
          open_interest: 200_000_000,
          volume_24h: 400_000_000,
          contract_type: 'perpetual',
        },
      ],
      'SOL',
      60.5
    );
    expect(report.venueCount).toBe(2);
    expect(report.totalOpenInterestUsd).toBe(700_000_000);
    expect(report.annualizedFundingPct).toBeGreaterThan(25);
    expect(report.regime).toBe('CROWDED_LONG');
    expect(report.avgDexBasisBps).toBeGreaterThan(90);

    // Traditional HIP-3 equity perp matches direct ticker NVDA, while Solana xStock NVDAx blocks synthetic stock perps (v11.0 Blocker #3)
    const nvdaDirect = analyzeDerivativesDivergence(
      [
        {
          market: 'Hyperliquid (Futures)',
          symbol: 'XYZ:NVDA-USD',
          price: '129.00',
          index: 128.8,
          basis: 0.15,
          funding_rate: 0.005,
          open_interest: 198_000_000,
          volume_24h: 300_000_000,
          contract_type: 'perpetual',
        },
      ],
      'NVDA',
      128.6
    );
    expect(nvdaDirect.venueCount).toBe(1);
    expect(nvdaDirect.baseSymbol).toBe('NVDA');
    expect(nvdaDirect.avgDexBasisBps).toBeGreaterThan(25);

    const nvdaXStock = analyzeDerivativesDivergence(
      [
        {
          market: 'Hyperliquid (Futures)',
          symbol: 'XYZ:NVDA-USD',
          price: '129.00',
          index: 128.8,
          basis: 0.15,
          funding_rate: 0.005,
          open_interest: 198_000_000,
          volume_24h: 300_000_000,
          contract_type: 'perpetual',
        },
      ],
      'NVDAx',
      128.6
    );
    expect(nvdaXStock.venueCount).toBe(0);
  });

  it('computes correlated wallet drawdown & thin-exit haircut under stress', () => {
    const report = buildWalletRiskReport('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', 10, [
      {
        mint: 'So11111111111111111111111111111111111111112',
        symbol: 'SOL',
        name: 'SOL',
        uiAmount: 10,
        priceUsd: 60,
        poolReserveUsd: 50_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      {
        mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        symbol: 'USDC',
        name: 'USDC',
        uiAmount: 400,
        priceUsd: 1,
        poolReserveUsd: null,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
      },
      {
        mint: 'ThinToken1111111111111111111111111111111111',
        symbol: 'MEME',
        name: 'MEME',
        uiAmount: 1000,
        priceUsd: 1,
        poolReserveUsd: 8000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);
    const stress = computeWalletStressScenarios(report);
    expect(stress.length).toBe(3);
    expect(stress[0].drawdownUsd).toBeGreaterThan(500);
    expect(stress[1].thinExitHaircutUsd).toBeGreaterThan(50);
    // Stablecoin USDC holds $400 floor across every crash
    for (const s of stress) {
      expect(s.postShockUsd).toBeGreaterThanOrEqual(400);
    }
  });

  it('computes empirical 30-day OLS Beta vs SOL and Stairwell exit ladder', () => {
    // Token moves exactly 2x SOL daily log returns -> Beta should be ~2.0
    const solBars: OhlcvBar[] = [];
    const tokBars: OhlcvBar[] = [];
    let pSol = 100;
    let pTok = 10;
    for (let d = 0; d < 20; d++) {
      const rSol = d % 2 === 0 ? 0.03 : -0.02;
      if (d > 0) {
        pSol *= Math.exp(rSol);
        pTok *= Math.exp(2 * rSol);
      }
      solBars.push({ timestamp: 1790000000 + d * 86400, open: pSol, high: pSol, low: pSol, close: pSol, volume: 1000 });
      tokBars.push({ timestamp: 1790000000 + d * 86400, open: pTok, high: pTok, low: pTok, close: pTok, volume: 1000 });
    }
    const emp = computeEmpiricalBeta(tokBars, solBars);
    expect(emp).not.toBeNull();
    expect(emp!.beta).toBeCloseTo(2.0, 2);

    const { rows: ladder, pacing } = buildExitLadder(
      [
        {
          orderUsd: 1000,
          inputAmountUi: 1000,
          expectedOutUi: 100,
          jupiterOutUi: 99.8,
          effectivePrice: 10.02,
          referencePrice: 10,
          slippageBps: 20,
          hiddenCostUsd: 2,
          jupiterPriceImpactPct: 0.2,
          routeLabels: ['Orca'],
        },
        {
          orderUsd: 2500,
          inputAmountUi: 2500,
          expectedOutUi: 250,
          jupiterOutUi: 249.1,
          effectivePrice: 10.036,
          referencePrice: 10,
          slippageBps: 36,
          hiddenCostUsd: 9,
          jupiterPriceImpactPct: 0.36,
          routeLabels: ['Whirlpool'],
        },
        {
          orderUsd: 6250,
          inputAmountUi: 6250,
          expectedOutUi: 625,
          jupiterOutUi: 620.0,
          effectivePrice: 10.08,
          referencePrice: 10,
          slippageBps: 80,
          hiddenCostUsd: 50,
          jupiterPriceImpactPct: 0.8,
          routeLabels: ['Raydium', 'Orca'],
        },
        {
          orderUsd: 25000,
          inputAmountUi: 25000,
          expectedOutUi: 2500,
          jupiterOutUi: 2450,
          effectivePrice: 10.2,
          referencePrice: 10,
          slippageBps: 200,
          hiddenCostUsd: 500,
          jupiterPriceImpactPct: 2.0,
          routeLabels: ['Raydium'],
        },
      ],
      25_000,
      undefined,
      {
        barsHourly: Array.from({ length: 120 }, (_, i) => ({
          timestamp: 1790000000 + i * 3600,
          open: 10,
          high: 10.2,
          low: 9.8,
          close: 10 * (1 + 0.015 * Math.sin(i / 4)),
          volume: 10_000,
        })),
        poolVolume24hUsd: 240_000,
        direction: 'buy',
      }
    );
    expect(ladder.length).toBe(4);
    expect(ladder.every((r) => r.hasLiveJupiterQuote)).toBe(true);
    expect(ladder[3].savingsVsSingleClipUsd).toBeGreaterThan(400);
    expect(ladder[0].almgrenDrift90Usd).toBe(0);
    expect(ladder[3].almgrenDrift90Usd).toBeGreaterThan(ladder[1].almgrenDrift90Usd);
    expect(ladder[3].historicalReplaySampleCount).toBeGreaterThan(50);
    expect(ladder[3].historicalReplayWinRatePct).not.toBeNull();
    expect(pacing.participationPacing.length).toBe(3);
  });

  it('v4.0 dead/delisted cohort cleanly separates survivors and produces non-zero survivorship bias gap', () => {
    // 1 healthy trending survivor (steady climb -> positive EMA strategy PnL) vs 1 CoinGecko delisted rug (initial pop -> -95% collapse)
    const survivorBars = Array.from({ length: 45 }, (_, i) => {
      const p = 100 * Math.pow(1.012, i);
      return { timestamp: 1790000000 + i * 86400, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1_000_000 };
    });
    const deadBars = Array.from({ length: 45 }, (_, i) => {
      const p = i < 15 ? 10 * Math.pow(1.04, i) : 10 * Math.pow(1.04, 14) * Math.pow(0.84, i - 14);
      return { timestamp: 1790000000 + i * 86400, open: p, high: p * 1.02, low: p * 0.96, close: p, volume: 20_000 };
    });

    const basket = runBasketBacktest(
      [
        {
          pool: {
            address: 'surv1',
            name: 'SOL / USDC',
            dex: 'orca',
            baseMint: 'So1',
            quoteMint: 'USDC',
            baseSymbol: 'SOL',
            quoteSymbol: 'USDC',
            basePriceUsd: 150,
            quotePriceUsd: 1,
            reserveUsd: 20_000_000,
            volume24hUsd: 50_000_000,
            volume1hUsd: 2_000_000,
            priceChange24hPct: 2,
            priceChange1hPct: 0.2,
            buys24h: 1000,
            sells24h: 900,
            poolCreatedAt: null,
            feeTierBps: 4,
            isAnomalyFlagged: false,
            category: 'bluechip',
            cohortStatus: 'SURVIVOR',
          },
          bars: survivorBars,
        },
        {
          pool: {
            address: 'dead1',
            name: '0XY / USDC',
            dex: 'raydium',
            baseMint: '0xy',
            quoteMint: 'USDC',
            baseSymbol: '0XY',
            quoteSymbol: 'USDC',
            basePriceUsd: 0.00001,
            quotePriceUsd: 1,
            reserveUsd: 1200,
            volume24hUsd: 50,
            volume1hUsd: 0,
            priceChange24hPct: -92,
            priceChange1hPct: 0,
            buys24h: 1,
            sells24h: 25,
            poolCreatedAt: null,
            feeTierBps: 25,
            isAnomalyFlagged: false,
            category: 'delisted_dead',
            cohortStatus: 'DEAD_DELISTED',
            isInactiveSource: true,
          },
          bars: deadBars,
        },
      ],
      {
        strategy: 'ema_breakout',
        capitalUsd: 10_000,
        positionPct: 80,
        feeBps: 10,
        stopLossPct: 8,
      },
      { totalInactiveSolanaTracked: 3832 }
    );

    expect(basket.survivorCount).toBe(1);
    expect(basket.deadDelistedCount).toBe(1);
    expect(basket.distressedCount).toBe(1);
    expect(basket.totalInactiveSolanaTracked).toBe(3832);
    expect(basket.survivorshipBiasGapPct).toBeGreaterThan(0);
    expect(basket.survivorOnlyNetReturnPct).toBeGreaterThan(basket.unbiasedNetReturnPct);
    expect(basket.assetSurvivorshipGapPct).toBeGreaterThan(0);
  });

  it('v5.0 red-team lock: prioritizes SOL and high-value tokens ahead of 250 spam mints', () => {
    const spamMints = Array.from({ length: 255 }, (_, i) => `SpamMint${String(i).padStart(36, '1')}`);
    const solMint = 'So11111111111111111111111111111111111111112';
    const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const prioritized = prioritizeWalletMintsForPricing([...spamMints, solMint, usdcMint], [], 90);
    expect(prioritized.length).toBe(90);
    expect(prioritized[0]).toBe(solMint);
    expect(prioritized[1]).toBe(usdcMint);
  });

  it('v5.0 red-team lock: classifyCohortPool never mislabels +402% rallies or deep liquid pools as collapsed', () => {
    const basePool: SolanaPoolSummary = {
      address: 'poolX',
      name: 'LIANG / SOL',
      dex: 'raydium',
      baseMint: 'm1',
      quoteMint: 'So1',
      baseSymbol: 'LIANG',
      quoteSymbol: 'SOL',
      basePriceUsd: 0.05,
      quotePriceUsd: 62,
      reserveUsd: 18_000,
      volume24hUsd: 200_000,
      volume1hUsd: 10_000,
      priceChange24hPct: 402.98,
      priceChange1hPct: 5,
      buys24h: 100,
      sells24h: 50,
      poolCreatedAt: null,
      feeTierBps: 25,
      isAnomalyFlagged: false,
      category: 'trending',
    };
    expect(classifyCohortPool(basePool, 402.98, 22)).toBe('SURVIVOR');
    expect(classifyCohortPool({ ...basePool, reserveUsd: 6_900_000 }, -45, 58)).toBe('SURVIVOR');
    expect(classifyCohortPool({ ...basePool, reserveUsd: 2_731 }, -78, 82)).toBe('DRAWDOWN_COLLAPSED');
    expect(
      classifyCohortPool(
        { ...basePool, category: 'delisted_dead', isInactiveSource: true, cohortStatus: 'DEAD_DELISTED' },
        -99.9,
        99.9
      )
    ).toBe('DEAD_DELISTED');
  });

  it('v5.0 LP out-of-range breach prob, 100% toxic conversion & rebalance drag invariants', () => {
    const narrow = computeOutOfRangeBreachProb(1.2, 30, 0.85, 1.2);
    const wide = computeOutOfRangeBreachProb(1.2, 30, 0.5, 2.0);
    expect(narrow.outOfRangeProbPct).toBeGreaterThan(wide.outOfRangeProbPct);
    expect(narrow.lowerBreachProbPct + narrow.upperBreachProbPct).toBeGreaterThan(0);

    const dropOut = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: -35,
      lowerRatio: 0.8,
      upperRatio: 1.25,
      fullRangeFeeAprPct: 25,
      effectiveRangeFeeAprPct: 80,
      horizonDays: 30,
    });
    expect(dropOut.inRange).toBe(false);
    expect(dropOut.clmmBasePct).toBe(100);
    expect(dropOut.clmmQuotePct).toBe(0);

    const pumpOut = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: 45,
      lowerRatio: 0.8,
      upperRatio: 1.25,
      fullRangeFeeAprPct: 25,
      effectiveRangeFeeAprPct: 80,
      horizonDays: 30,
    });
    expect(pumpOut.inRange).toBe(false);
    expect(pumpOut.clmmBasePct).toBe(0);
    expect(pumpOut.clmmQuotePct).toBe(100);

    const evals = evaluateLpPools(
      [
        {
          address: 'orca1',
          name: 'SOL / USDC',
          dex: 'orca',
          baseMint: 'So1',
          quoteMint: 'USDC',
          baseSymbol: 'SOL',
          quoteSymbol: 'USDC',
          basePriceUsd: 62,
          quotePriceUsd: 1,
          reserveUsd: 10_000_000,
          volume24hUsd: 25_000_000,
          volume1hUsd: 1_000_000,
          priceChange24hPct: 1,
          priceChange1hPct: 0.1,
          buys24h: 100,
          sells24h: 100,
          poolCreatedAt: null,
          feeTierBps: 4,
          isAnomalyFlagged: false,
        },
      ],
      1.1,
      10_000,
      30,
      0.85,
      1.2
    );
    expect(evals[0].rebalanceDragPct).toBeGreaterThan(0);
    expect(evals[0].netClmmEdgeAfterRebalancePct).toBeLessThan(evals[0].netClmmEdgeVsHodlPct);
  });

  it('v5.0 US Equity Session detection & security defense-in-depth sanitization', () => {
    // EST (-05:00 in Dec): Mon Dec 7 2026 11:00 ET -> REGULAR_OPEN
    expect(getUsEquitySessionStatus(new Date('2026-12-07T16:00:00Z')).code).toBe('REGULAR_OPEN');
    expect(getUsEquitySessionStatus(new Date('2026-12-07T22:00:00Z')).code).toBe('AFTER_HOURS');
    expect(getUsEquitySessionStatus(new Date('2026-12-07T12:00:00Z')).code).toBe('PRE_MARKET');
    expect(getUsEquitySessionStatus(new Date('2026-12-08T03:00:00Z')).code).toBe('OVERNIGHT_CLOSED');
    expect(getUsEquitySessionStatus(new Date('2026-12-06T16:00:00Z')).code).toBe('WEEKEND_CLOSED');

    expect(isValidBase58('So11111111111111111111111111111111111111112')).toBe(true);
    expect(isValidBase58('bad<script>mint')).toBe(false);
    expect(clampNumber('999999999', 100, 10000, 500)).toBe(10000);
    const sampleCgToken = ['CG', 'DummyKeyValue12345'].join('-');
    const clean = sanitizeErrorMessage(
      new Error(`Failed calling https://rpc.helius.xyz/?api-key=abc with ${sampleCgToken} on C:\\secret\\.env.local`)
    );
    expect(clean).not.toContain(sampleCgToken);
    expect(clean).not.toContain('api-key=abc');
    expect(clean).not.toContain('.env.local');

    resetRateLimitStore();
    expect(checkRateLimit('ip1', 2, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit('ip1', 2, 60_000, 1001).allowed).toBe(true);
    expect(checkRateLimit('ip1', 2, 60_000, 1002).allowed).toBe(false);
  });

  it('v5.1 red-team lock: LP out-of-range breach halts fee accrual strictly (0d fees) & fmtPct avoids -0.00%', () => {
    // Tight [-15%, +20%] CLMM experiencing a -40% crash must strictly halt fee accrual
    // instead of masking an instant crash behind 30d phantom fee credits.
    const crash = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: -40,
      lowerRatio: 0.85,
      upperRatio: 1.2,
      fullRangeFeeAprPct: 35,
      effectiveRangeFeeAprPct: 280,
      horizonDays: 30,
    });
    expect(crash.inRange).toBe(false);
    expect(crash.clmmFeesAccruedUsd).toBe(0);
    expect(crash.clmmMaxFeeCushionUsd).toBeGreaterThan(2_000);
    expect(crash.clmmPnlUsd).toBe(crash.clmmInstantPnlUsd);
    expect(crash.clmmPnlUsd).toBeLessThan(0);
    expect(crash.clmmBasePct).toBe(100);

    // Zero / negative-dust percentage formatting must never output "-0.00%"
    expect(fmtPct(-0.0001)).toBe('0.00%');
    expect(fmtPct(-0.0049)).toBe('0.00%');
    expect(fmtPct(0.0049)).toBe('0.00%');
    expect(fmtPct(-1.25)).toBe('-1.25%');
    expect(fmtNum(-0.0001, 2)).toBe('0.00');
    expect(fmtUsd(-1e-13)).toBe('$0.00');

    // Spoof phantom-mark quarantine must drop $0-vol spoof airdrops while keeping genuine EURC/SOL
    expect(isPhantomAirdropMark('HVsTZQBmomA6PvRbHfqFs897ApeLTdjKDE41CDNx6Pxk', 171_000_000, 0)).toBe(true);
    expect(isPhantomAirdropMark('HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', 29_660_000, 3_471_328)).toBe(false);
    expect(isPhantomAirdropMark('So11111111111111111111111111111111111111112', 50_000_000, 0)).toBe(false);
  });

  it('v6.0 custom pool injection preserves cohort classification and increments customInjectedCount', () => {
    const survivorBars = makeSineBars(60, 100, 10);
    const deadBars = survivorBars.map((b, i) => ({
      ...b,
      open: 100 * Math.exp(-0.08 * i),
      high: 102 * Math.exp(-0.08 * i),
      low: 96 * Math.exp(-0.08 * i),
      close: 98 * Math.exp(-0.08 * i),
    }));
    const customBars = makeSineBars(60, 42, 6);

    const makePool = (address: string, name: string, reserveUsd: number, opts?: Partial<SolanaPoolSummary>): SolanaPoolSummary => ({
      address,
      name,
      dex: 'raydium',
      baseMint: address,
      quoteMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      baseSymbol: name.split('/')[0],
      quoteSymbol: 'USDC',
      basePriceUsd: 1,
      quotePriceUsd: 1,
      reserveUsd,
      volume24hUsd: reserveUsd * 0.6,
      volume1hUsd: reserveUsd * 0.03,
      priceChange24hPct: 1,
      priceChange1hPct: 0.2,
      buys24h: 100,
      sells24h: 90,
      poolCreatedAt: null,
      feeTierBps: 25,
      isAnomalyFlagged: false,
      ...opts,
    });

    const basket = runBasketBacktest(
      [
        { pool: makePool('PoolInjectedCustom111111111111111111111111', 'WIF / USDC', 850_000, { isCustomInjected: true }), bars: customBars },
        { pool: makePool('PoolSurvivor111111111111111111111111111111', 'SOL / USDC', 14_000_000, { category: 'bluechip' }), bars: survivorBars },
        { pool: makePool('PoolDead1111111111111111111111111111111111', 'DEAD / USDC', 1_200, { category: 'delisted_dead', isInactiveSource: true }), bars: deadBars },
      ],
      {
        strategy: 'ema_breakout',
        capitalUsd: 10_000,
        positionPct: 50,
        feeBps: 25,
        stopLossPct: 8,
        timeframeSeconds: 86_400,
        slippageMultiplier: 1,
      }
    );

    expect(basket.poolCount).toBe(3);
    expect(basket.customInjectedCount).toBe(1);
    const injectedRun = basket.runs.find((r) => r.poolAddress.startsWith('PoolInjectedCustom'));
    expect(injectedRun?.isCustomInjected).toBe(true);
    expect(injectedRun?.cohortStatus).toBe('SURVIVOR');
    expect(basket.deadDelistedCount).toBe(1);
  });

  it('v6.0 multi-asset execution depth matrix ranks deeper pools first and measures dispersion', () => {
    const barsHourly = makeSineBars(168, 100, 3, 1796000000);
    const makeTiers = (baseBps: number, stepBps: number) =>
      [100, 1000, 2500, 6250, 25000].map((orderUsd, idx) => ({
        orderUsd,
        inputAmountUi: orderUsd,
        expectedOutUi: orderUsd / 100,
        jupiterOutUi: (orderUsd / 100) * (1 - (idx === 0 ? 0 : baseBps + stepBps * idx) / 10_000),
        effectivePrice: 100,
        referencePrice: 100,
        slippageBps: idx === 0 ? 0 : baseBps + stepBps * idx,
        crossVenueBasisBps: -12,
        hiddenCostUsd: idx === 0 ? 0 : (orderUsd * (baseBps + stepBps * idx)) / 10_000,
        jupiterPriceImpactPct: 0.1,
        routeLabels: ['Raydium'],
      }));

    const matrix = buildExecutionDepthMatrix(
      [
        {
          symbol: 'WIF',
          name: 'dogwifhat',
          mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
          poolAddress: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx',
          badge: 'Long-Tail Beta',
          isRwa: false,
          reserveUsd: 1_900_000,
          poolVolume24hUsd: 2_500_000,
          referencePriceUsd: 0.12,
          crossVenueBasisBps: -25,
          points: makeTiers(20, 40),
          barsHourly,
        },
        {
          symbol: 'SOL',
          name: 'Wrapped SOL',
          mint: 'So11111111111111111111111111111111111111112',
          poolAddress: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
          badge: 'Blue-Chip',
          isRwa: false,
          reserveUsd: 15_000_000,
          poolVolume24hUsd: 40_000_000,
          referencePriceUsd: 62.5,
          crossVenueBasisBps: -15,
          points: makeTiers(0.2, 0.3),
          barsHourly,
        },
        {
          symbol: 'NVDAx',
          name: 'NVIDIA xStock',
          mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
          poolAddress: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
          badge: 'Tokenized Equity',
          isRwa: true,
          reserveUsd: 700_000,
          poolVolume24hUsd: 900_000,
          referencePriceUsd: 134,
          crossVenueBasisBps: -18,
          points: makeTiers(8, 12),
          barsHourly,
        },
      ],
      25_000,
      'buy'
    );

    expect(matrix.rows.length).toBe(3);
    expect(matrix.bestSymbol).toBe('SOL');
    expect(matrix.worstSymbol).toBe('WIF');
    expect(matrix.rows[0].rank).toBe(1);
    expect(matrix.rows[0].fillabilityTier).toBe('INSTITUTIONAL_DEEP');
    expect(matrix.rows[2].rank).toBe(3);
    expect(matrix.rows[2].fillabilityTier).toBe('THIN_TAIL');
    expect(matrix.dispersionBps).toBeGreaterThan(100);
    expect(matrix.rows[2].savingsUsd).toBeGreaterThan(0);
    expect(matrix.rows.find((r) => r.symbol === 'NVDAx')?.isRwa).toBe(true);
  });

  it('v6.0 CSV escaping preserves numeric signs, prevents formula injection, and serializes cohort runs', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsvCell('SOL, USDC')).toBe('"SOL, USDC"');
    expect(escapeCsvCell(-1.25)).toBe('-1.25');

    const bars = makeSineBars(45, 50, 5);
    const basket = runBasketBacktest(
      [
        {
          pool: {
            address: 'PoolInjected111111111111111111111111111111',
            name: 'PUMP / SOL',
            dex: 'raydium',
            baseMint: 'A',
            quoteMint: 'B',
            baseSymbol: 'PUMP',
            quoteSymbol: 'SOL',
            basePriceUsd: 0.1,
            quotePriceUsd: 62,
            reserveUsd: 500_000,
            volume24hUsd: 250_000,
            volume1hUsd: 12_000,
            priceChange24hPct: 2,
            priceChange1hPct: 0.5,
            buys24h: 50,
            sells24h: 45,
            poolCreatedAt: null,
            feeTierBps: 25,
            isAnomalyFlagged: false,
            isCustomInjected: true,
          },
          bars,
        },
      ],
      {
        strategy: 'ema_breakout',
        capitalUsd: 10_000,
        positionPct: 50,
        feeBps: 25,
        stopLossPct: 8,
      }
    );

    const cohortCsv = buildCohortSummaryCsv(basket, 'ema_breakout', '1d (90d)');
    expect(cohortCsv).toContain('customInjected');
    expect(cohortCsv).toContain('PUMP / SOL');
    expect(cohortCsv).toContain(',true,');
    expect(cohortCsv).not.toContain('-0.00');

    const tradesCsv = buildBacktestTradesCsv(basket.runs[0].result.trades);
    expect(tradesCsv.split('\n')[0]).toContain('grossPnlUsd,feeUsd,slippageUsd,netPnlUsd');
  });

  it('v6.0 executive brief markdown and CSV exports include CoinGecko attribution and all 4 proofs', () => {
    const sample = {
      generatedAtIso: '2026-12-09T16:30:00.000Z',
      slot: 479_500_000,
      lp: {
        symbol: 'JUP',
        poolName: 'JUP / SOL',
        dailyVolPct: 4.1,
        effectiveAprPct: 192.4,
        outOfRangeProbPct: 82.0,
        rebalanceDragPct: 2.8,
        crash40NetUsd: 6240,
        crash40PnlUsd: -3760,
      },
      wallet: {
        report: {
          address: 'AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK',
          solBalance: 114.77,
          totalValueUsd: 7200,
          trueExitValueUsd: 7198,
          estimatedExitHaircutUsd: 2,
          pricedTokenCount: 20,
          unpricedTokenCount: 5,
          spoofFilteredCount: 1,
          spoofFilteredPhantomUsd: 171_056_254,
          hhiIndex: 9948,
          portfolioBetaVsSol: 1.0,
          measuredBetaCoveragePct: 99.8,
          concentrationRegime: 'CRITICAL' as const,
          buckets: { solPct: 99.7, stablePct: 0.1, rwaPct: 0, longTailPct: 0.2 },
          thinExitCount: 3,
          holdings: [],
        },
        pnl: null,
      },
    };

    const md = buildExecutiveBriefMarkdown(sample);
    expect(md).toContain('# TailQuant v13.2 — Executive Quantitative Risk Memo');
    expect(md).not.toContain('-0.00%');
    expect(md).toContain('Data provided by CoinGecko API');
    expect(md).toContain('Proof 1');
    expect(md).toContain('Proof 2');
    expect(md).toContain('Proof 3');
    expect(md).toContain('Proof 4');
    expect(md).toContain('Excluded 1 phantom mark(s)');

    const briefCsv = buildExecutiveBriefCsv(sample);
    expect(briefCsv).toContain('proof2_lp,crash40InstantPnlUsd,-3760.00');
    expect(briefCsv).toContain('proof4_wallet,solBalance,114.7700');
  });

  it('v6.1 classifies malformed pool search strings separately from valid tickers and base58 pools', () => {
    expect(classifyPoolSearchQuery('not-a-valid-pool').kind).toBe('malformed_address');
    expect(classifyPoolSearchQuery('0x1234abcdef').kind).toBe('malformed_address');
    expect(classifyPoolSearchQuery('bad_pool!!').kind).toBe('malformed_address');
    expect(classifyPoolSearchQuery('EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx').kind).toBe('base58_pool');
    expect(classifyPoolSearchQuery('BONK').kind).toBe('ticker_search');
    expect(classifyPoolSearchQuery('$WIF').kind).toBe('ticker_search');
    expect(classifyPoolSearchQuery('NVDAx').kind).toBe('ticker_search');
    expect(classifyPoolSearchQuery('SOL / USDC').kind).toBe('ticker_search');
  });
});
