import { describe, expect, it } from 'vitest';
import { runBasketBacktest } from './backtest/basket';
import { compareAllStrategies, runBacktest } from './backtest/engine';
import { computeStrategyStatistics } from './backtest/statistics';
import type { BacktestParams } from './backtest/types';
import { runParameterSensitivityGrid } from './backtest/validation';
import { scanCrossDexDislocations } from './execution/cross-dex';
import { recommendTwapSplits } from './execution/pacing';
import { computeHedgedCarrySummary } from './lp/carry-hedging';
import { DEFAULT_LP_RANGE } from './lp/constants';
import { evaluateLpPools } from './lp/evaluator';
import { buildIlCurve, evaluateClmmRatio } from './lp/math';
import { buildWalletRiskReport, classifyHoldingBucket } from './portfolio/risk-engine';
import { computeWalletStressScenarios } from './portfolio/stress';
import { detectUnicodeConfusable, isPhantomAirdropMark } from './shared/anomaly';
import { ANTI_FOUC_SCRIPT, buildStrictCspHeader } from './shared/csp';
import { fmtNegPct, fmtNegUsd } from './shared/format';
import { SOL_MINT, USDC_MINT } from './shared/presets';
import { getUsEquitySessionStatus } from './shared/rwa-session';
import {
  checkRateLimit,
  clampInt,
  isValidBase58,
  resetRateLimitStore,
  sanitizeErrorMessage,
} from './shared/security';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';

function makeSeries(count: number, stepSec = 3600): OhlcvBar[] {
  const start = 1_780_000_000;
  const priceAt = (idx: number) =>
    Math.max(10, 100 + Math.sin(idx / 10) * 28 + (idx % 23 === 0 ? -4 : 0.3 * idx));
  return Array.from({ length: count }, (_, i) => {
    const close = priceAt(i);
    const open = i === 0 ? close : priceAt(i - 1); // intentionally match prevClose to test next-open fills
    return {
      timestamp: start + i * stepSec,
      open,
      high: Math.max(open, close) * 1.004,
      low: Math.min(open, close) * 0.996,
      close,
      volume: 100_000 + (i % 5) * 10_000,
    };
  });
}

describe('TailQuant v10.0 Quantitative, Stress & Security Invariants', () => {
  it('evaluates 100% of 150 whale holdings across NAV, HHI, buckets, residual summary & monotonic stress', () => {
    const holdings = [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        uiAmount: 500,
        priceUsd: 60,
        poolReserveUsd: 15_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      ...Array.from({ length: 149 }, (_, i) => ({
        mint: `Tok${String(i).padStart(3, '0')}111111111111111111111111111111111111`,
        symbol: `TAIL${i}`,
        name: `Tail Token ${i}`,
        uiAmount: 1000,
        priceUsd: Math.max(0.05, 1.5 - i * 0.008),
        poolReserveUsd: 25_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        measuredBeta: 1.2,
      })),
    ];

    const report = buildWalletRiskReport('5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9', 500, holdings);
    expect(report.holdings).toHaveLength(40);
    expect(report.residualHoldingsSummary).toBeDefined();
    expect(report.residualHoldingsSummary!.count).toBe(110);
    expect(report.stressPositions).toHaveLength(150);

    const visibleUsd = report.holdings.reduce((s, h) => s + h.valueUsd, 0);
    expect(visibleUsd + report.residualHoldingsSummary!.totalValueUsd).toBeCloseTo(
      report.totalValueUsd,
      4
    );

    const scenarios = computeWalletStressScenarios(report);
    expect(scenarios).toHaveLength(3);
    expect(scenarios[2].postShockUsd).toBeLessThanOrEqual(scenarios[1].postShockUsd);
    expect(scenarios[1].postShockUsd).toBeLessThanOrEqual(scenarios[0].postShockUsd);
    expect(scenarios[0].postShockUsd).toBeLessThanOrEqual(report.trueExitValueUsd);
    expect(report.trueExitValueUsd).toBeLessThanOrEqual(report.totalValueUsd);
  });

  it('classifies EURC & USDG as zero-beta STABLE and marks 0-balance wallets isEmptyWallet', () => {
    expect(classifyHoldingBucket('HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', 'EURC')).toBe('STABLE');
    expect(classifyHoldingBucket('2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', 'USDG')).toBe('STABLE');

    const eurcReport = buildWalletRiskReport('11111111111111111111111111111111', 0, [
      {
        mint: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr',
        symbol: 'EURC',
        name: 'Euro Coin',
        uiAmount: 10_000,
        priceUsd: 1.08,
        poolReserveUsd: 50_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);
    expect(eurcReport.holdings[0].betaVsSol).toBe(0);
    expect(eurcReport.estimatedExitHaircutUsd).toBe(0);
    expect(eurcReport.isEmptyWallet).toBe(false);

    const empty = buildWalletRiskReport('11111111111111111111111111111111', 0, [], {
      totalTokenAccounts: 0,
    });
    expect(empty.isEmptyWallet).toBe(true);
    expect(empty.totalValueUsd).toBe(0);
  });

  it('enforces 32-byte Base58 validation, Unicode spoof checks, reserve-ratio phantom traps & scrubbing', () => {
    expect(isValidBase58('22222222222222222222222222222222')).toBe(false);
    expect(isValidBase58('11111111111111111111111111111111')).toBe(true);
    expect(isValidBase58(SOL_MINT)).toBe(true);
    expect(isValidBase58(USDC_MINT)).toBe(true);

    expect(detectUnicodeConfusable('ＳＯＬ').flagged).toBe(true);
    expect(detectUnicodeConfusable('SOL\u200B').flagged).toBe(true);
    expect(detectUnicodeConfusable('MASΚ').flagged).toBe(true);

    // Raw mark $500 > 2.5x of $100 pool reserve with $10 daily volume -> quarantined
    expect(isPhantomAirdropMark('ScamMint111111111111111111111111111111111', 500, 10, 'AIRDROP', 100)).toBe(true);
    expect(isPhantomAirdropMark(SOL_MINT, 50_000, 10, 'SOL', 100)).toBe(false);

    const msg = sanitizeErrorMessage(
      new Error('Failed CG-Secret123456 at https://pro-api.coingecko.com/api/v3/onchain/pools')
    );
    expect(msg).not.toContain('CG-Secret');
    expect(msg).not.toContain('pro-api.coingecko.com');
    expect(msg).not.toContain('/onchain/');

    // [MEDIUM-02]: JS runtime engine exceptions / TypeErrors never leak internals or Windows paths
    for (const rawRuntimeErr of [
      new Error('TypeError: Cannot read properties of undefined (reading foo) at C:\\Users\\Acer\\secret.ts:10:2'),
      new TypeError('Cannot read properties of null (reading oosNetReturnPct)'),
      new SyntaxError('Unexpected token < in JSON at position 0'),
      new ReferenceError('window is not defined'),
      new RangeError('Maximum call stack size exceeded'),
    ]) {
      expect(sanitizeErrorMessage(rawRuntimeErr, 'Fallback')).toBe('Fallback');
    }
    expect(clampInt('30.0001', 14, 180, 60)).toBe(30);

    resetRateLimitStore();
    const r1 = checkRateLimit('test:1', 3, 60_000, 1_000_000);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(2);
  });

  it('computes Boudt et al. mES strictly > mVaR95 on skewed fat tails & uses actual next opens and complete sample dates', () => {
    const eq: Array<{
      timestamp: number;
      iso: string;
      price: number;
      netEquity: number;
      grossEquity: number;
      drawdownPct: number;
    }> = [];
    let nav = 10_000;
    for (let i = 0; i < 120; i++) {
      // Mostly small body movements (±0.3%) plus rare larger moves -> excess kurtosis > 0, mild negative skew (-0.3)
      const core = Math.sin(i * 1.9) * 0.003;
      const tail = i === 17 || i === 53 || i === 91 ? -0.014 : i === 37 || i === 79 ? 0.011 : 0;
      nav *= 1 + core + tail;
      eq.push({
        timestamp: 1_780_000_000 + i * 3600,
        iso: '',
        price: 100 * (nav / 10_000),
        netEquity: nav,
        grossEquity: nav,
        drawdownPct: 0,
      });
    }
    const bars = makeSeries(120);
    const stats = computeStrategyStatistics({
      bars,
      equityCurve: eq,
      observedAnnualSharpe: 0.8,
      trialAnnualSharpes: [0.2, 0.4, 0.8, 0.1, -0.3, 0.5, 0.6, 0.3, -0.1],
      historicalVar95Pct: 3.0,
      historicalCvar99Pct: 6.0,
    });
    expect(stats.maillardValid).toBe(true);
    expect(stats.cfModifiedCvar99Pct).toBeGreaterThan(stats.cfModifiedVar95Pct);

    const baseParams: BacktestParams = {
      strategy: 'donchian_breakout',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 25,
      stopLossPct: 8,
      poolReserveUsd: 500_000,
      executionTiming: 'close',
    };
    const closeRes = runBacktest('pool1', 'SOL/USDC', bars, baseParams);
    const nextRes = runBacktest('pool1', 'SOL/USDC', bars, {
      ...baseParams,
      executionTiming: 'next_open',
    });
    // Contiguous candles can have identical close and next-open prices.
    expect(closeRes.tradeCount).toBeGreaterThan(0);
    expect(nextRes.trades[0].entryTimestamp).toBeGreaterThan(closeRes.trades[0].entryTimestamp);
    expect(nextRes.trades[0].entryPrice).toBe(bars.find(b => b.timestamp === nextRes.trades[0].entryTimestamp)?.open);

    const benchmarks = compareAllStrategies('pool1', 'SOL/USDC', bars, baseParams);
    expect(benchmarks).toHaveLength(6);

    const grid = runParameterSensitivityGrid('pool1', 'SOL/USDC', bars, {
      ...baseParams,
      strategy: 'rsi_reversion',
    });
    expect(grid.cells).toHaveLength(9);
    const oosRes = runBacktest('pool1', 'SOL/USDC', bars.slice(Math.floor(bars.length * 0.6)), {
      ...baseParams,
      strategy: 'rsi_reversion',
      paramOverrides: { rsiEntry: 28, rsiExit: 62 },
    });
    expect(grid.cells[0].tradeCount).toBe(oosRes.tradeCount);

    const longDaily = makeSeries(200, 86_400);
    const poolSummary: SolanaPoolSummary = {
      address: 'DailyPool11111111111111111111111111111111111',
      name: 'SOL/USDC',
      dex: 'raydium',
      baseMint: SOL_MINT,
      quoteMint: USDC_MINT,
      baseSymbol: 'SOL',
      quoteSymbol: 'USDC',
      basePriceUsd: 100,
      quotePriceUsd: 1,
      reserveUsd: 1_000_000,
      volume24hUsd: 500_000,
      volume1hUsd: 20_000,
      priceChange24hPct: 1,
      priceChange1hPct: 0.1,
      buys24h: 100,
      sells24h: 100,
      poolCreatedAt: null,
      feeTierBps: 25,
      isAnomalyFlagged: false,
      cohortStatus: 'SURVIVOR',
    };
    const basket = runBasketBacktest([{ pool: poolSummary, bars: longDaily }], {
      ...baseParams,
      timeframeSeconds: 86_400,
    });
    expect(basket.combinedEquityCurve).toHaveLength(longDaily.length);
  });

  it('calibrates CLMM APR dilution, supports asymmetric/out-of-range IL, unhedged carry, Cross-DEX & US holidays', () => {
    const clmmPool: SolanaPoolSummary = {
      address: 'OrcaWhirlpool1111111111111111111111111111111',
      name: 'SOL/USDC',
      dex: 'orca_clmm',
      baseMint: SOL_MINT,
      quoteMint: USDC_MINT,
      baseSymbol: 'SOL',
      quoteSymbol: 'USDC',
      basePriceUsd: 100,
      quotePriceUsd: 1,
      reserveUsd: 1_000_000,
      volume24hUsd: 1_000_000,
      volume1hUsd: 40_000,
      priceChange24hPct: 0,
      priceChange1hPct: 0,
      buys24h: 100,
      sells24h: 100,
      poolCreatedAt: null,
      feeTierBps: 5,
      isAnomalyFlagged: false,
    };

    const tightLowCap = evaluateLpPools([clmmPool], 0.65, 1_000, 30, 0.99, 1.01)[0];
    const tightHighCap = evaluateLpPools([clmmPool], 0.65, 500_000, 30, 0.99, 1.01)[0];
    expect(tightLowCap.effectiveRangeFeeAprPct).toBeLessThan(200);
    expect(tightHighCap.effectiveRangeFeeAprPct).toBeLessThan(tightLowCap.effectiveRangeFeeAprPct);
    expect(tightLowCap.activeFeeShareMultiplier).toBeLessThan(tightLowCap.clmmEfficiencyMultiplier);

    const asym = evaluateClmmRatio(1.2, 0.5, 2.0);
    expect(asym.il).toBeLessThanOrEqual(0);
    const singleSideUpper = evaluateClmmRatio(1.25, 1.1, 1.4);
    expect(singleSideUpper.v0).toBeGreaterThan(0);
    expect(singleSideUpper.quoteWeightPct).toBeGreaterThan(0);

    const ilCurve = buildIlCurve(0.8, 1.25);
    expect(ilCurve.some((p) => Math.abs(p.priceRatio - 0.2) < 1e-6)).toBe(true);
    expect(ilCurve.some((p) => Math.abs(p.priceRatio - 3.0) < 1e-6)).toBe(true);

    const unhedged = computeHedgedCarrySummary({
      effectiveRangeFeeAprPct: 25,
      clmmEfficiencyMultiplier: 5,
      timeInRangeProbPct: 65,
      expectedLvrCostPct: 2,
      rebalanceDragPct: 1,
      realizedVolPct: 80,
      horizonDays: 30,
      perpAnnualFundingPct: 12,
      perpVenue: 'Solana',
      hasDirectPerp: false,
      targetSymbol: 'WIF',
    });
    expect(unhedged.shortHedgeRatio).toBe(0);
    expect(unhedged.fundingCarryAprPct).toBe(0);
    expect(unhedged.deltaHedgedCarryAprPct).toBeCloseTo(unhedged.unhedgedCarryAprPct, 8);

    // Cross-DEX must NOT pair baseMint/SOL against baseMint/USDC
    const cross = scanCrossDexDislocations([
      { ...clmmPool, address: 'p1', dex: 'orca', quoteMint: SOL_MINT, basePriceUsd: 100 },
      { ...clmmPool, address: 'p2', dex: 'raydium', quoteMint: USDC_MINT, basePriceUsd: 110 },
    ]);
    expect(cross).toHaveLength(0);

    const holiday = getUsEquitySessionStatus(new Date('2026-12-25T16:00:00Z'));
    expect(holiday.code).toBe('HOLIDAY_CLOSED');
    expect(holiday.label).toContain('Christmas Day');

    // Recommend TWAP skips unroutable null single-clip and solves proven routable 25x slice size cleanly
    const twap = recommendTwapSplits(
      [
        { orderUsd: 1_000, inputAmountUi: 1_000, expectedOutUi: 10, jupiterOutUi: 10, effectivePrice: 1, referencePrice: 1, slippageBps: 5, hiddenCostUsd: 0.5, jupiterPriceImpactPct: 0.05, routeLabels: ['Orca'] },
        { orderUsd: 25_000, inputAmountUi: 25_000, expectedOutUi: 0, jupiterOutUi: 0, effectivePrice: 0, referencePrice: 1, slippageBps: null, unroutable: true, hiddenCostUsd: 0, jupiterPriceImpactPct: 0, routeLabels: ['Unroutable'] },
      ],
      25_000,
      25
    );
    expect(twap.optimalSlices).toBe(25);
    expect(twap.recommendedSliceSlippageBps).toBe(5);
  });

  it('v10.1: enforces 100%-allocated unstopped Buy & Hold benchmark (tradeCount === 1) through -35% dips', () => {
    const start = 1_785_000_000;
    const closes = [100, 92, 64, 72, 95, 130, 160]; // -36% intra-window drawdown then +60% rally
    const dipBars: OhlcvBar[] = closes.map((c, idx) => ({
      timestamp: start + idx * 86_400,
      open: c,
      high: c * 1.02,
      low: c * 0.97,
      close: c,
      volume: 1_000_000,
    }));

    const bh = runBacktest('sol-pool', 'SOL/USDC', dipBars, {
      strategy: 'buy_and_hold',
      capitalUsd: 10_000,
      positionPct: 50, // ignored for buy_and_hold -> forced 100%
      feeBps: 25,
      stopLossPct: 8, // ignored for buy_and_hold -> no stop-out on -36% dip
      poolReserveUsd: 5_000_000,
    });
    expect(bh.tradeCount).toBe(1);
    expect(bh.trades[0].sizeUsd).toBeLessThanOrEqual(10_000);
    expect(bh.trades[0].sizeUsd).toBeGreaterThan(9_900);
    expect(bh.netReturnPct).toBeGreaterThanOrEqual(-100);
    expect(bh.trades[0].exitReason).toBe('end_of_window');
    expect(bh.grossReturnPct).toBeCloseTo(bh.underlyingReturnPct * (bh.trades[0].sizeUsd / 10_000), 6);
  });

  it('v10.1: updates Break-Even σ* & Delta-Hedged Carry live across range/capital, sets 0% Out-of-Range, locks Strict CSP & zero negative-zero', () => {
    expect(DEFAULT_LP_RANGE.lowerRatio).toBe(0.8);
    expect(DEFAULT_LP_RANGE.upperRatio).toBe(1.25);

    const clmmPool: SolanaPoolSummary = {
      address: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
      name: 'SOL/USDC',
      dex: 'orca_clmm',
      baseMint: SOL_MINT,
      quoteMint: USDC_MINT,
      baseSymbol: 'SOL',
      quoteSymbol: 'USDC',
      basePriceUsd: 60,
      quotePriceUsd: 1,
      reserveUsd: 14_000_000,
      volume24hUsd: 25_000_000,
      volume1hUsd: 1_000_000,
      priceChange24hPct: 0,
      priceChange1hPct: 0,
      buys24h: 100,
      sells24h: 100,
      poolCreatedAt: null,
      feeTierBps: 4,
      isAnomalyFlagged: false,
    };

    const tight10k = evaluateLpPools([clmmPool], 0.85, 10_000, 30, 0.99, 1.01)[0];
    const wide10k = evaluateLpPools([clmmPool], 0.85, 10_000, 30, 0.4, 2.0)[0];
    const wide10m = evaluateLpPools([clmmPool], 0.85, 10_000_000, 30, 0.4, 2.0)[0];
    const oor = evaluateLpPools([clmmPool], 0.85, 10_000, 30, 1.1, 1.4)[0];

    const cTight = computeHedgedCarrySummary({
      ...tight10k,
      realizedVolPct: 85,
      horizonDays: 30,
      perpAnnualFundingPct: 10,
      perpVenue: 'Drift',
      hasDirectPerp: true,
      targetSymbol: 'SOL',
      lowerRatio: 0.99,
      upperRatio: 1.01,
    });
    const cWide10k = computeHedgedCarrySummary({
      ...wide10k,
      realizedVolPct: 85,
      horizonDays: 30,
      perpAnnualFundingPct: 10,
      perpVenue: 'Drift',
      hasDirectPerp: true,
      targetSymbol: 'SOL',
      lowerRatio: 0.4,
      upperRatio: 2.0,
    });
    const cWide10m = computeHedgedCarrySummary({
      ...wide10m,
      realizedVolPct: 85,
      horizonDays: 30,
      perpAnnualFundingPct: 10,
      perpVenue: 'Drift',
      hasDirectPerp: true,
      targetSymbol: 'SOL',
      lowerRatio: 0.4,
      upperRatio: 2.0,
    });
    const cOor = computeHedgedCarrySummary({
      ...oor,
      realizedVolPct: 85,
      horizonDays: 30,
      perpAnnualFundingPct: 10,
      perpVenue: 'Drift',
      hasDirectPerp: true,
      targetSymbol: 'SOL',
      lowerRatio: 1.1,
      upperRatio: 1.4,
    });

    expect(cTight.breakEvenVolPct).not.toBeCloseTo(cWide10k.breakEvenVolPct, 2);
    expect(cWide10m.deltaHedgedCarryAprPct).toBeLessThan(cWide10k.deltaHedgedCarryAprPct);
    expect(cOor.effectiveRangeFeeAprPct).toBe(0);
    expect(cOor.breakEvenVolPct).toBe(0);

    // Strict Nonce + SHA-256 CSP contains NO 'unsafe-inline' inside script-src
    const csp = buildStrictCspHeader('abcNonce123==', 'deadbeefHash==');
    const scriptDirective = csp.split(';').find((d) => d.trim().startsWith('script-src')) || '';
    expect(scriptDirective).toContain("'nonce-abcNonce123=='");
    expect(scriptDirective).toContain("'sha256-deadbeefHash=='");
    expect(scriptDirective).toContain("'strict-dynamic'");
    expect(scriptDirective).not.toContain("'unsafe-inline'");
    expect(ANTI_FOUC_SCRIPT).toContain('tq-theme');

    // Negative zero sanitization
    expect(fmtNegUsd(-0.002)).toBe('$0.00');
    expect(fmtNegUsd(0)).toBe('$0.00');
    expect(fmtNegPct(-0.002, 2)).toBe('0.00%');
    expect(fmtNegPct(-0.04, 1)).toBe('0.0%');
  });

  it('v10.2: uncapped Buy & Hold full-capital benchmark matches dead-pool -100% return and marks Sensitivity N/A', () => {
    const start = 1_780_000_000;
    const deadBars: OhlcvBar[] = [1.0, 0.4, 0.05, 0.000001].map((close, idx, arr) => ({
      timestamp: start + idx * 3600,
      open: idx === 0 ? 1.0 : arr[idx - 1],
      high: Math.max(close, idx === 0 ? 1.0 : arr[idx - 1]),
      low: Math.min(close, idx === 0 ? 1.0 : arr[idx - 1]),
      close,
      volume: 100,
    }));

    const deadBuyHold = runBacktest('0xy-dead-pool', '0xy/USDC', deadBars, {
      strategy: 'buy_and_hold',
      capitalUsd: 1_000,
      positionPct: 50,
      feeBps: 25,
      stopLossPct: 8,
      poolReserveUsd: 7.74,
      executionTiming: 'close',
    });

    expect(deadBuyHold.tradeCount).toBe(1);
    expect(deadBuyHold.trades[0].sizeUsd).toBeGreaterThan(700);
    expect(deadBuyHold.trades[0].sizeUsd).toBeLessThan(1_000);
    expect(deadBuyHold.netReturnPct).toBeGreaterThanOrEqual(-100);
    expect(deadBuyHold.netPnlUsd).toBeCloseTo(-1_000, 1);

    const gridNa = runParameterSensitivityGrid('sol-pool', 'SOL/USDC', makeSeries(60), {
      strategy: 'buy_and_hold',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 25,
      stopLossPct: 8,
      poolReserveUsd: 500_000,
      executionTiming: 'close',
    });

    expect(gridNa.notApplicable).toBe(true);
    expect(gridNa.cells).toHaveLength(0);
    expect(gridNa.fragilityStatus).toBe('N_A');
    expect(gridNa.notApplicableReason).toContain('Buy & Hold Benchmark');
  });
});
