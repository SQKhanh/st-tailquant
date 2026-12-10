import { describe, expect, it } from 'vitest';
import { runBacktest } from './backtest/engine';
import { runParameterSensitivityGrid, runWalkForwardValidation } from './backtest/validation';
import { classifyCohortPool, runBasketBacktest } from './backtest/basket';
import { recommendTwapSplits } from './execution/pacing';
import { computeExecutableRwaArbSpread, enrichTokenizedStocksWithNetArb } from './execution/rwa-arb';
import {
  computeExpectedLvrCostPct,
  computeOutOfRangeBreachProb,
  computeSigmaCoupledRebalanceDragPct,
} from './lp/breach-lvr';
import { cpmmImpermanentLoss, clmmImpermanentLoss } from './lp/math';
import { evaluateLpPools, simulateLpScenario } from './lp/evaluator';
import { buildWalletRiskReport, prioritizeWalletMintsForPricing } from './portfolio/risk-engine';
import { detectPoolAnomaly, detectUnicodeConfusable, isPhantomAirdropMark } from './shared/anomaly';
import { fmtPct } from './shared/format';
import { SOL_MINT, USDC_MINT } from './shared/presets';
import { escapeCsvCell } from './export/serializers';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';

function makeSeries(count: number, startTs = 1796000000): OhlcvBar[] {
  const out: OhlcvBar[] = [];
  for (let i = 0; i < count; i++) {
    const close = 50 + 8 * Math.sin(i * 0.28) + i * 0.14;
    const open = i === 0 ? close : out[i - 1].close;
    out.push({
      timestamp: startTs + i * 86_400,
      open,
      high: Math.max(open, close) * 1.02,
      low: Math.min(open, close) * 0.98,
      close,
      volume: 250_000 + (i % 5) * 90_000,
    });
  }
  return out;
}

describe('TailQuant v7.0 Domain Invariants & Upgrades', () => {
  it('enforces Reflection Principle First-Passage Touch Prob >= Terminal Exceedance and separates explicit LVR', () => {
    const b = computeOutOfRangeBreachProb(1.2, 30, 0.85, 1.2);
    expect(b.firstPassageTouchProbPct).toBeGreaterThanOrEqual(b.terminalOutOfRangeProbPct);
    expect(b.firstPassageTouchProbPct).toBeLessThanOrEqual(100);
    expect(b.terminalOutOfRangeProbPct).toBeGreaterThan(20);

    const lowVolLvr = computeExpectedLvrCostPct(0.4, 30, 8, 70);
    const highVolLvr = computeExpectedLvrCostPct(1.6, 30, 8, 70);
    expect(highVolLvr).toBeGreaterThan(lowVolLvr);

    const lowDrag = computeSigmaCoupledRebalanceDragPct({
      annualizedVol: 0.4,
      horizonDays: 30,
      lowerRatio: 0.85,
      upperRatio: 1.2,
      firstPassageTouchProbPct: 35,
      feeTierBps: 25,
    });
    const highDrag = computeSigmaCoupledRebalanceDragPct({
      annualizedVol: 1.6,
      horizonDays: 30,
      lowerRatio: 0.85,
      upperRatio: 1.2,
      firstPassageTouchProbPct: 92,
      feeTierBps: 25,
    });
    expect(highDrag).toBeGreaterThan(lowDrag);
  });

  it('locks closed-form CPMM/CLMM IL and strict 0d halted fee invariant on out-of-range breach', () => {
    expect(cpmmImpermanentLoss(2)).toBeCloseTo((2 * Math.SQRT2) / 3 - 1, 8);
    expect(Math.abs(clmmImpermanentLoss(0.65, 0.85, 1.2))).toBeGreaterThan(
      Math.abs(cpmmImpermanentLoss(0.65))
    );

    const crash = simulateLpScenario({
      capitalUsd: 10_000,
      shockPct: -40,
      lowerRatio: 0.85,
      upperRatio: 1.2,
      fullRangeFeeAprPct: 30,
      effectiveRangeFeeAprPct: 240,
      horizonDays: 30,
    });
    expect(crash.inRange).toBe(false);
    expect(crash.clmmFeesAccruedUsd).toBe(0);
    expect(crash.clmmBasePct).toBe(100);
    expect(crash.clmmPnlUsd).toBeLessThan(0);

    const samplePool: SolanaPoolSummary = {
      address: 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg',
      name: 'JUP / SOL',
      dex: 'meteora',
      baseMint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      quoteMint: SOL_MINT,
      baseSymbol: 'JUP',
      quoteSymbol: 'SOL',
      basePriceUsd: 0.5,
      quotePriceUsd: 62,
      reserveUsd: 1_400_000,
      volume24hUsd: 800_000,
      volume1hUsd: 35_000,
      priceChange24hPct: 2,
      priceChange1hPct: 0.2,
      buys24h: 120,
      sells24h: 110,
      poolCreatedAt: null,
      feeTierBps: 10,
      isAnomalyFlagged: false,
    };
    const evals = evaluateLpPools([samplePool], 1.1, 10_000, 30, 0.85, 1.2);
    expect(evals[0].firstPassageTouchProbPct).toBeGreaterThanOrEqual(
      evals[0].terminalOutOfRangeProbPct
    );
    expect(evals[0].expectedLvrCostPct).toBeGreaterThan(0);
    expect(evals[0].netClmmEdgeAfterLvrPct).toBeLessThan(evals[0].expectedFeeReturnHorizonPct);
  });

  it('evaluates Walk-Forward 60/40 IS/OOS degradation & 9-cell Parameter Sensitivity Grid cleanly', () => {
    const bars = makeSeries(90);
    const params = {
      strategy: 'ema_breakout' as const,
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 15,
      stopLossPct: 8,
      poolReserveUsd: 1_500_000,
      timeframeSeconds: 86_400,
    };

    const res = runBacktest('Pool111', 'SOL / USDC', bars, params);
    expect(res.netPnlUsd).toBeCloseTo(res.grossPnlUsd - res.feeDragUsd - res.slippageDragUsd, 8);
    expect(res.cvar99Pct).toBeGreaterThanOrEqual(res.var95Pct);
    expect(res.liquidityAssumptionNote).toContain('Spot reserve proxy');

    const wf = runWalkForwardValidation('Pool111', 'SOL / USDC', bars, params);
    expect(wf.isValid).toBe(true);
    expect(wf.isBarCount).toBe(54);
    expect(wf.oosBarCount).toBe(36);
    expect(['LOW', 'MODERATE', 'HIGH_OVERFIT']).toContain(wf.overfitRisk);

    const grid = runParameterSensitivityGrid('Pool111', 'SOL / USDC', bars, params);
    expect(grid.cells.length).toBe(9);
    expect(grid.cells.filter((c) => c.isChampion).length).toBe(1);
    expect(['ROBUST', 'MODERATE', 'FRAGILE', 'UNPROFITABLE']).toContain(grid.fragilityStatus);
  });

  it('catches Greek Unicode confusables (MASΚ, LΑΥER) while preserving SOL/EURC & RWA net arb spread', () => {
    expect(detectUnicodeConfusable('MASΚ').flagged).toBe(true);
    expect(detectUnicodeConfusable('LΑΥER').flagged).toBe(true);
    expect(detectUnicodeConfusable('BONK').flagged).toBe(false);

    expect(detectPoolAnomaly('MASΚ / SOL', 500_000, 10_000).flagged).toBe(true);
    expect(isPhantomAirdropMark('WeirdMint111', 200, 50_000, 'MASΚ')).toBe(true);
    expect(isPhantomAirdropMark('HVsTZQBmomA6PvRbHfqFs897ApeLTdjKDE41CDNx6Pxk', 171_000_000, 0)).toBe(
      true
    );
    expect(isPhantomAirdropMark(USDC_MINT, 1_000_000, 0)).toBe(false);

    const smallSpread = computeExecutableRwaArbSpread(-12, 18, 2);
    expect(smallSpread.netArbSpreadBps).toBe(0);
    expect(smallSpread.isExecutableArb).toBe(false);

    const bigSpread = computeExecutableRwaArbSpread(65, 18, 2);
    expect(bigSpread.estimatedRoundTripCostBps).toBe(20);
    expect(bigSpread.netArbSpreadBps).toBe(45);
    expect(bigSpread.isExecutableArb).toBe(true);

    const enriched = enrichTokenizedStocksWithNetArb([
      {
        id: 'nvidia-xstock',
        symbol: 'NVDAX',
        name: 'NVIDIA xStock',
        image: '',
        priceUsd: 134,
        marketCapUsd: 10_000_000,
        volume24hUsd: 2_000_000,
        change24hPct: 1.5,
        solanaMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
        solanaOnchainPriceUsd: 135,
        premiumBps: 74.6,
      },
      {
        id: 'apple-xstock',
        symbol: 'AAPLX',
        name: 'Apple xStock',
        image: '',
        priceUsd: 220,
        marketCapUsd: 10_000_000,
        volume24hUsd: 2_000_000,
        change24hPct: 0.5,
        solanaMint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
        solanaOnchainPriceUsd: 221.64,
        solanaPoolReserveUsd: 10_000_000,
        premiumBps: 74.6,
      },
    ]);
    // Conservative unknown-reserve cost (28+2=30 bps) -> 74.6 - 30 = 44.6 bps
    expect(enriched[0].isExecutableArb).toBe(true);
    expect(enriched[0].netArbSpreadBps).toBeCloseTo(44.6, 1);
    // Deep $10M pool cost (14+2=16 bps) -> 74.6 - 16 = 58.6 bps
    expect(enriched[1].isExecutableArb).toBe(true);
    expect(enriched[1].netArbSpreadBps).toBeCloseTo(58.6, 1);
  });

  it('maintains TWAP monotonicity, 250-token SOL priority, positive cohort safety & formatting', () => {
    const twap = recommendTwapSplits(
      [
        {
          orderUsd: 100,
          inputAmountUi: 100,
          expectedOutUi: 1,
          jupiterOutUi: 1,
          effectivePrice: 100,
          referencePrice: 100,
          slippageBps: 0,
          hiddenCostUsd: 0,
          jupiterPriceImpactPct: 0,
          routeLabels: ['Orca'],
        },
        {
          orderUsd: 25_000,
          inputAmountUi: 25_000,
          expectedOutUi: 250,
          jupiterOutUi: 245,
          effectivePrice: 102.04,
          referencePrice: 100,
          slippageBps: 204,
          hiddenCostUsd: 510,
          jupiterPriceImpactPct: 2,
          routeLabels: ['Raydium'],
        },
      ],
      25_000,
      25
    );
    expect(twap.optimalSlices).toBeGreaterThan(1);
    expect(twap.estimatedSavedUsd).toBeGreaterThan(0);

    const spam = Array.from({ length: 249 }, (_, i) => `Spam${i}11111111111111111111111111111`);
    const ordered = prioritizeWalletMintsForPricing([...spam, SOL_MINT, USDC_MINT], [], 40);
    expect(ordered[0]).toBe(SOL_MINT);
    expect(ordered[1]).toBe(USDC_MINT);

    const report = buildWalletRiskReport('Wallet111', 100, [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        uiAmount: 100,
        priceUsd: 62,
        poolReserveUsd: 15_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);
    expect(report.trueExitValueUsd).toBeLessThanOrEqual(report.totalValueUsd);

    const positivePool: SolanaPoolSummary = {
      address: 'Pos111',
      name: 'RALLY / SOL',
      dex: 'raydium',
      baseMint: 'A',
      quoteMint: SOL_MINT,
      baseSymbol: 'RALLY',
      quoteSymbol: 'SOL',
      basePriceUsd: 2,
      quotePriceUsd: 62,
      reserveUsd: 5_000,
      volume24hUsd: 25_000,
      volume1hUsd: 1_000,
      priceChange24hPct: 50,
      priceChange1hPct: 5,
      buys24h: 100,
      sells24h: 20,
      poolCreatedAt: null,
      feeTierBps: 25,
      isAnomalyFlagged: false,
    };
    expect(classifyCohortPool(positivePool, 145, 75)).toBe('SURVIVOR');

    const basket = runBasketBacktest(
      [{ pool: { ...positivePool, isCustomInjected: true }, bars: makeSeries(40) }],
      {
        strategy: 'ema_breakout',
        capitalUsd: 10_000,
        positionPct: 50,
        feeBps: 25,
        stopLossPct: 8,
      }
    );
    expect(basket.customInjectedCount).toBe(1);
    expect(fmtPct(-0.0001)).toBe('0.00%');
    expect(escapeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });
});
