import { describe, expect, it } from 'vitest';
import { runBacktest } from './backtest/engine';
import { computeStrategyStatistics } from './backtest/statistics';
import type { BacktestStrategyId } from './backtest/types';
import { runWalkForwardValidation } from './backtest/validation';
import { scanCrossDexDislocations } from './execution/cross-dex';
import { buildExecutionDepthMatrix } from './execution/matrix';
import { analyzeDerivativesDivergence } from './execution/flow-derivatives';
import { recommendTwapSplits } from './execution/pacing';
import { buildExecutiveBriefCsv, escapeCsvCell } from './export/serializers';
import { computeDeltaHedgedLpCarry } from './lp/carry-hedging';
import { evaluateLpPools, simulateLpScenario } from './lp/evaluator';
import { computeCorrelationAndTailMatrix } from './portfolio/correlation';
import { detectUnicodeConfusable, isPhantomAirdropMark } from './shared/anomaly';
import { estimatePeriodsPerYear } from './shared/ohlcv';
import { computeBuyValueLossBps } from './shared/slippage-math';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';
import { buildVolatilityProfile } from './shared/volatility';

function makeCollapse99Bars(): OhlcvBar[] {
  const prices = [
    100, 108, 92, 105, 80, 95, 65, 82, 50, 68, 35, 52, 22, 34, 14, 24, 9, 16, 5, 8, 2.5, 4, 1.2, 1.0,
  ];
  return prices.map((close, idx) => {
    const open = idx === 0 ? 100 : prices[idx - 1];
    return {
      timestamp: 1_796_000_000 + idx * 3600,
      open,
      high: Math.max(open, close) * 1.05,
      low: Math.min(open, close) * 0.72,
      close,
      volume: 15_000,
    };
  });
}

describe('TailQuant v11.0 Mainnet Torture & Property-Based Quant Locks', () => {
  it('TQ-BLITZ-01 / Blocker #1: Spot unleveraged netReturnPct >= -100% across all 6 strategies under 2000bps fee & 3x collapse', () => {
    const bars = makeCollapse99Bars();
    const strategies: BacktestStrategyId[] = [
      'ema_breakout',
      'rsi_reversion',
      'donchian_breakout',
      'zscore_reversion',
      'volume_regime',
      'buy_and_hold',
    ];

    for (const strategy of strategies) {
      for (const timing of ['close', 'next_open'] as const) {
        const res = runBacktest('collapse-pool', 'COLLAPSE/USDC', bars, {
          strategy,
          capitalUsd: 1_000,
          positionPct: 100,
          feeBps: 2_000,
          stopLossPct: 8,
          poolReserveUsd: 1_000,
          slippageMultiplier: 3,
          executionTiming: timing,
        });
        expect(res.netPnlUsd).toBeGreaterThanOrEqual(-1_000 - 1e-6);
        expect(res.netReturnPct).toBeGreaterThanOrEqual(-100 - 1e-6);
        expect(res.maxDrawdownPct).toBeLessThanOrEqual(100 + 1e-6);
        for (const pt of res.equityCurve) {
          expect(pt.netEquity).toBeGreaterThanOrEqual(0);
        }
        const lastEq = res.equityCurve[res.equityCurve.length - 1]?.netEquity ?? 0;
        expect(lastEq).toBeCloseTo(Math.max(0, 1_000 + res.netPnlUsd), 4);
      }
    }
  });

  it('Blocker #2: UNROUTABLE NVDAx $5M never ranks #1 Best Depth, is excluded from Dispersion & TWAP Savings <= orderUsd', () => {
    const dummyBars = makeCollapse99Bars();
    const nvdaxPoints = [100, 1000, 5000, 25000, 5_000_000].map((orderUsd) =>
      orderUsd < 100_000
        ? {
            orderUsd,
            inputAmountUi: orderUsd,
            expectedOutUi: orderUsd / 132,
            jupiterOutUi: (orderUsd / 132) * 0.999,
            effectivePrice: 132.13,
            referencePrice: 132,
            slippageBps: 9.5,
            crossVenueBasisBps: 9.5,
            hiddenCostUsd: orderUsd * 0.00095,
            jupiterPriceImpactPct: 0.095,
            routeLabels: ['Orca'],
            unroutable: false,
          }
        : {
            orderUsd,
            inputAmountUi: orderUsd,
            expectedOutUi: 0,
            jupiterOutUi: 0,
            effectivePrice: 0,
            referencePrice: 132,
            slippageBps: null,
            crossVenueBasisBps: 0,
            hiddenCostUsd: 0,
            jupiterPriceImpactPct: 0,
            routeLabels: [],
            unroutable: true,
            errorReason: 'HTTP 400 from Jupiter',
          }
    );

    const buyLossBps = computeBuyValueLossBps(80 * 100, 100);
    expect(buyLossBps).toBeLessThanOrEqual(10_000);
    expect(buyLossBps).toBeCloseTo(9875, 1);

    const exhaustedPoints = [
      {
        orderUsd: 100,
        inputAmountUi: 100,
        expectedOutUi: 100,
        jupiterOutUi: 100,
        effectivePrice: 1,
        referencePrice: 1,
        slippageBps: 0,
        crossVenueBasisBps: 0,
        hiddenCostUsd: 0,
        jupiterPriceImpactPct: 0,
        routeLabels: ['Orca'],
        unroutable: false,
      },
      {
        orderUsd: 200_000,
        inputAmountUi: 200_000,
        expectedOutUi: 200_000,
        jupiterOutUi: 160_000,
        effectivePrice: 1.25,
        referencePrice: 1,
        slippageBps: 2_000,
        crossVenueBasisBps: 2_000,
        hiddenCostUsd: 40_000,
        jupiterPriceImpactPct: 20,
        routeLabels: ['Orca'],
        unroutable: false,
      },
      {
        orderUsd: 5_000_000,
        inputAmountUi: 5_000_000,
        expectedOutUi: 5_000_000,
        jupiterOutUi: 62_500,
        effectivePrice: 80,
        referencePrice: 1,
        slippageBps: buyLossBps,
        crossVenueBasisBps: 0,
        hiddenCostUsd: (5_000_000 * buyLossBps) / 10_000,
        jupiterPriceImpactPct: buyLossBps / 100,
        routeLabels: ['Orca'],
        unroutable: false,
      },
    ];

    const solOkPoints = [100, 1000, 5000, 25000, 5_000_000].map((orderUsd) => ({
      orderUsd,
      inputAmountUi: orderUsd,
      expectedOutUi: orderUsd / 60,
      jupiterOutUi: (orderUsd / 60) * 0.998,
      effectivePrice: 60.12,
      referencePrice: 60,
      slippageBps: orderUsd >= 5_000_000 ? 18 : 2,
      crossVenueBasisBps: 5,
      hiddenCostUsd: orderUsd * (orderUsd >= 5_000_000 ? 0.0018 : 0.0002),
      jupiterPriceImpactPct: orderUsd >= 5_000_000 ? 0.18 : 0.02,
      routeLabels: ['Orca'],
      unroutable: false,
    }));

    const twapRes = recommendTwapSplits(exhaustedPoints, 5_000_000, 25);
    expect(twapRes.estimatedSavedUsd).toBeLessThanOrEqual(5_000_000);
    expect(twapRes.estimatedSavedUsd).toBeGreaterThanOrEqual(0);

    const matrix = buildExecutionDepthMatrix(
      [
        {
          symbol: 'NVDAx',
          name: 'NVIDIA xStock',
          mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
          poolAddress: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
          badge: 'RWA',
          isRwa: true,
          reserveUsd: 1_500_000,
          poolVolume24hUsd: 800_000,
          referencePriceUsd: 132,
          crossVenueBasisBps: 0,
          points: nvdaxPoints,
          barsHourly: dummyBars,
        },
        {
          symbol: 'WIF',
          name: 'dogwifhat',
          mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
          poolAddress: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx',
          badge: 'Meme',
          isRwa: false,
          reserveUsd: 3_000_000,
          poolVolume24hUsd: 2_000_000,
          referencePriceUsd: 1,
          crossVenueBasisBps: 0,
          points: exhaustedPoints,
          barsHourly: dummyBars,
        },
        {
          symbol: 'SOL',
          name: 'Wrapped SOL',
          mint: 'So11111111111111111111111111111111111111112',
          poolAddress: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
          badge: 'Blue-Chip',
          isRwa: false,
          reserveUsd: 15_000_000,
          poolVolume24hUsd: 25_000_000,
          referencePriceUsd: 60,
          crossVenueBasisBps: 0,
          points: solOkPoints,
          barsHourly: dummyBars,
        },
      ],
      5_000_000,
      'buy'
    );

    expect(matrix.bestSymbol).toBe('SOL');
    expect(matrix.rows[0].fillabilityTier).toBe('INSTITUTIONAL_DEEP'); // 18 bps < 25 bps -> NOT TWAP REQ
    expect(matrix.rows[1].symbol).toBe('WIF');
    expect(matrix.rows[1].fillabilityTier).toBe('LIQUIDITY_EXHAUSTED');
    expect(matrix.rows[1].savingsUsd).toBeLessThanOrEqual(5_000_000);
    expect(matrix.rows[2].symbol).toBe('NVDAx');
    expect(matrix.rows[2].status).toBe('UNROUTABLE');
    expect(matrix.rows[2].singleClipImpactBps).toBeNull();
    expect(matrix.worstSymbol).toBe('WIF');
    expect(matrix.dispersionBps).toBeCloseTo(buyLossBps - 18, 1);
  });

  it('Blocker #3: LP OOR zeroes LVR & Exp IL, Initial-Composition HODL matches IL identically, JitoSOL/SOL keeps <5% pair vol & NVDAUSDT perp rejected', () => {
    const jitoPool: SolanaPoolSummary = {
      address: 'Hp53XEtt4S8SvPCXarsLSdGfZBuUr5mMmZmX2DRNXQKp',
      name: 'JitoSOL / SOL',
      dex: 'orca_clmm',
      baseMint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
      quoteMint: 'So11111111111111111111111111111111111111112',
      baseSymbol: 'JitoSOL',
      quoteSymbol: 'SOL',
      basePriceUsd: 78,
      quotePriceUsd: 60,
      reserveUsd: 12_000_000,
      volume24hUsd: 4_000_000,
      volume1hUsd: 150_000,
      priceChange24hPct: 0,
      priceChange1hPct: 0,
      buys24h: 100,
      sells24h: 100,
      poolCreatedAt: null,
      feeTierBps: 2,
      isAnomalyFlagged: false,
    };

    // Upper OOR [-40%, -10%] AND Lower OOR [+10%, +40%]
    for (const [low, high] of [
      [0.6, 0.9],
      [1.1, 1.4],
    ]) {
      const ev = evaluateLpPools([jitoPool], 0.02, 10_000, 30, low, high, {
        [jitoPool.address]: 0.018,
      })[0];
      expect(ev.effectiveRangeFeeAprPct).toBe(0);
      expect(ev.expectedLvrCostPct).toBe(0);
      expect(ev.expectedClmmIlHorizonPct).toBe(0);
      expect(ev.rebalanceDragPct).toBe(0);
      expect(ev.netClmmEdgeAfterLvrPct).toBe(0);
      expect(ev.pairAnnualVolPct).toBeCloseTo(1.8, 4);
    }

    const simOor = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: -50,
      lowerRatio: 0.6,
      upperRatio: 0.9,
      fullRangeFeeAprPct: 12,
      effectiveRangeFeeAprPct: 0,
      horizonDays: 30,
    });
    expect(simOor.clmmInstantValueUsd - simOor.clmmHodlValueUsd).toBeCloseTo(simOor.clmmIlUsd, 6);

    const tinyBars: OhlcvBar[] = Array.from({ length: 40 }, (_, i) => ({
      timestamp: 1_796_000_000 + i * 3600,
      open: 3.14e-8 * (1 + (i % 2 === 0 ? 0.001 : -0.001)),
      high: 3.15e-8,
      low: 3.13e-8,
      close: 3.14e-8 * (1 + (i % 3 === 0 ? 0.0012 : -0.0006)),
      volume: 1000,
    }));
    const microVol = buildVolatilityProfile(tinyBars);
    expect(microVol.annualizedVol).toBeGreaterThanOrEqual(0.002);

    const nvdaxPerp = analyzeDerivativesDivergence(
      [
        {
          market: 'Binance Futures',
          symbol: 'NVDAUSDT',
          price: 133,
          open_interest: 15_000_000,
          funding_rate: 0.01,
          contract_type: 'perpetual',
        },
      ],
      'NVDAx',
      132
    );
    expect(nvdaxPerp.venueCount).toBe(0);

    const xStockCarry = computeDeltaHedgedLpCarry({
      effectiveRangeFeeAprPct: 20,
      expectedLvrCostHorizonPct: 2,
      rebalanceDragHorizonPct: 0.5,
      horizonDays: 30,
      perpAnnualFundingPct: 0,
      hasDirectPerp: false,
      targetSymbol: 'NVDAx',
    });
    expect(xStockCarry.perpVenue).toBe('No Native Solana xStock Perp — Spot/LP Exposure Only');
  });

  it('Major #1 & #2 & CSV: 0-trade DSR=N/A & no HIGH-KURT, PF=null, Sharpe Drift N/A, 15m=35040/yr, Greek spam quarantine, Low-Beta Q25 & CSV formula escaping', () => {
    // 15m interval check
    const bars15m: OhlcvBar[] = Array.from({ length: 30 }, (_, i) => ({
      timestamp: 1_796_000_000 + i * 900,
      open: 1.0,
      high: 1.0002,
      low: 0.9998,
      close: 1.0,
      volume: 5000,
    }));
    expect(estimatePeriodsPerYear(bars15m, 900)).toBe(35_040);

    const flatRes = runBacktest('usdc-usdt', 'USDC/USDT', bars15m, {
      strategy: 'rsi_reversion',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 1,
      stopLossPct: 5,
      poolReserveUsd: 10_000_000,
    });
    expect(flatRes.tradeCount).toBe(0);
    expect(flatRes.sharpeRatio).toBe(0);

    const zeroStats = computeStrategyStatistics({
      bars: bars15m,
      equityCurve: flatRes.equityCurve,
      observedAnnualSharpe: 0,
      trialAnnualSharpes: [0, 0],
      historicalVar95Pct: 0,
      historicalCvar99Pct: 0,
      tradeCount: 0,
    });
    expect(zeroStats.zeroVariance).toBe(true);
    expect(zeroStats.dsrVerdict).toBe('N_A');
    expect(zeroStats.maillardStatus).toBe('ZERO_VARIANCE_NA');
    expect(zeroStats.excessKurtosis).toBeLessThanOrEqual(3);

    const wfZero = runWalkForwardValidation('usdc-usdt', 'USDC/USDT', bars15m, {
      strategy: 'rsi_reversion',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 1,
      stopLossPct: 5,
      poolReserveUsd: 10_000_000,
    });
    expect(wfZero.overfitRisk).toBe('N_A');
    expect(wfZero.sharpeDegradationNote).toBe('N/A (0 OOS Trades)');

    // Always-winning linear uptrend -> PF = null (0 losses -> ∞)
    const upBars: OhlcvBar[] = Array.from({ length: 40 }, (_, i) => ({
      timestamp: 1_796_000_000 + i * 3600,
      open: 100 + i * 2,
      high: 101 + i * 2,
      low: 100 + i * 2,
      close: 101 + i * 2,
      volume: 100_000,
    }));
    const winRes = runBacktest('up', 'UP/USDC', upBars, {
      strategy: 'buy_and_hold',
      capitalUsd: 10_000,
      positionPct: 100,
      feeBps: 0,
      stopLossPct: 10,
      poolReserveUsd: 10_000_000,
    });
    expect(winRes.profitFactor).toBeNull();

    // Greek homoglyph & Bidi Isolate spoof spam quarantined regardless of USD mark
    for (const bad of [
      'MASΚ',
      'LΑΥER',
      'TITCΟIN',
      'ΖBCN',
      'FARTCΟIN',
      'USDC\u2067fake\u2069',
      '\u2066USDC\u2069',
      '\u061CUSDC',
    ]) {
      expect(detectUnicodeConfusable(bad).flagged).toBe(true);
      expect(isPhantomAirdropMark('SpamMint111111111111111111111111111111111', 1.25, 900_000, bad)).toBe(true);
    }

    // Correlation: Crash Beta 0.25 with strong linear co-movement -> LOW_BETA_COMOVEMENT, NEVER CRASH_CONTAGION
    const solSeries: OhlcvBar[] = [];
    const rwaSeries: OhlcvBar[] = [];
    let pSol = 100;
    let pRwa = 100;
    for (let i = 0; i < 40; i++) {
      const r = i % 3 === 0 ? -0.06 - (i % 5) * 0.01 : 0.02 + (i % 4) * 0.005;
      pSol *= Math.exp(r);
      pRwa *= Math.exp(r * 0.25);
      solSeries.push({ timestamp: 1_796_000_000 + i * 86_400, open: pSol, high: pSol, low: pSol, close: pSol, volume: 1 });
      rwaSeries.push({ timestamp: 1_796_000_000 + i * 86_400, open: pRwa, high: pRwa, low: pRwa, close: pRwa, volume: 1 });
    }
    const corr = computeCorrelationAndTailMatrix([
      { symbol: 'SOL', isRwa: false, bars: solSeries },
      { symbol: 'GOOGLx', isRwa: true, bars: rwaSeries },
    ]);
    expect(corr.crashTailRows[1].crashTailBeta).toBeCloseTo(0.25, 2);
    expect(corr.crashTailRows[1].verdict).toBe('LOW_BETA_COMOVEMENT');

    // CSV formula injection guard (including leading whitespace / tab / cr)
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell(' =1+1')).toBe("' =1+1");
    expect(escapeCsvCell('  +cmd')).toBe("'  +cmd");
    expect(escapeCsvCell('\t-2+3')).toBe("'\t-2+3");
    expect(escapeCsvCell('\t+1')).toBe("'\t+1");
    expect(escapeCsvCell('+CMD()')).toBe("'+CMD()");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('\t=1')).toBe("'\t=1");
    expect(escapeCsvCell('\r=1')).toBe('"\'\r=1"');
    const briefCsv = buildExecutiveBriefCsv({
      generatedAtIso: '2026-12-10T00:00:00Z',
      lp: {
        symbol: 'X',
        poolName: '-1+cmd() / USDC',
        dailyVolPct: 1,
        effectiveAprPct: 5,
        outOfRangeProbPct: 10,
        rebalanceDragPct: 0.2,
        crash40NetUsd: 9000,
        crash40PnlUsd: -1000,
      },
    });
    expect(briefCsv).toContain("'-1+cmd() / USDC");

    // Cross-dex smoke sanity so helper import stays verified
    expect(scanCrossDexDislocations([], 5000)).toEqual([]);
  });
});
