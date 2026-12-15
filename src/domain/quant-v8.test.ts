import { describe, expect, it } from 'vitest';
import {
  computeBootstrapTailCis,
  computeRegimeAttribution,
  computeStrategyStatistics,
  isCornishFisherMonotonic,
} from './backtest/statistics';
import { runParameterSensitivityGrid } from './backtest/validation';
import type { EquityPoint } from './backtest/types';
import { scanCrossDexDislocations } from './execution/cross-dex';
import { computeBreakEvenVolatilityPct, computeDeltaHedgedLpCarry } from './lp/carry-hedging';
import { computeCorrelationAndTailMatrix } from './portfolio/correlation';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';
import { buildVolatilityProfile } from './shared/volatility';

function buildBars(count: number, stepRet = 0.002, withGap = false): OhlcvBar[] {
  const out: OhlcvBar[] = [];
  let px = 100;
  for (let i = 0; i < count; i++) {
    const gap = withGap && i % 5 === 0 ? 0.03 * (i % 2 === 0 ? 1 : -1) : 0;
    const open = px * (1 + gap);
    const drift = i % 3 === 0 ? -stepRet * 1.4 : stepRet * 2.1;
    const close = Math.max(1, open * (1 + drift));
    const high = Math.max(open, close) * 1.018;
    const low = Math.min(open, close) * 0.985;
    out.push({ timestamp: 1_796_000_000 + i * 3600, open, high, low, close, volume: 100_000 });
    px = close;
  }
  return out;
}

describe('TailQuant v8.0 Econometric Frontier & Invariants (18–25)', () => {
  it('Invariant 18 & 19: DSR falls monotonically with trial count N and MinBTL enforces sample sufficiency', () => {
    const bars = buildBars(168, 0.004);
    const equityCurve: EquityPoint[] = bars.map((b, i) => ({
      timestamp: b.timestamp,
      iso: new Date(b.timestamp * 1000).toISOString(),
      price: b.close,
      grossEquity: 10_000 * (1 + 0.0012 * i + (i % 4 === 0 ? -0.001 : 0.0008)),
      netEquity: 10_000 * (1 + 0.001 * i + (i % 4 === 0 ? -0.0012 : 0.0007)),
      drawdownPct: i % 4 === 0 ? 1.2 : 0,
    }));

    const lowTrials = computeStrategyStatistics({
      bars,
      equityCurve,
      observedAnnualSharpe: 1.8,
      trialAnnualSharpes: [1.8, 0.4, -0.2],
      historicalVar95Pct: 1.5,
      historicalCvar99Pct: 2.1,
      trialsCount: 2,
    });
    const highTrials = computeStrategyStatistics({
      bars,
      equityCurve,
      observedAnnualSharpe: 1.8,
      trialAnnualSharpes: [1.8, 0.4, -0.2],
      historicalVar95Pct: 1.5,
      historicalCvar99Pct: 2.1,
      trialsCount: 50,
    });

    expect(highTrials.expectedMaxAnnualSharpe).toBeGreaterThan(lowTrials.expectedMaxAnnualSharpe);
    expect(highTrials.deflatedSharpeProb).toBeLessThanOrEqual(lowTrials.deflatedSharpeProb);
    expect(highTrials.minBtlBars).toBeGreaterThan(lowTrials.minBtlBars);
    expect(highTrials.deflatedSharpeProb).toBeGreaterThanOrEqual(0);
    expect(highTrials.deflatedSharpeProb).toBeLessThanOrEqual(1);
  });

  it('Invariant 20 & 21: Maillard guard blocks extreme kurtosis breakdown & Bootstrap seed is deterministic', () => {
    expect(isCornishFisherMonotonic(-0.3, 1.2)).toBe(true);
    expect(isCornishFisherMonotonic(-4.5, 32)).toBe(false);

    const sample = [-0.14, -0.08, -0.03, -0.01, 0.005, 0.01, 0.02, 0.03, 0.015, -0.04, 0.025, 0.01];
    const run1 = computeBootstrapTailCis(sample, 42, 400);
    const run2 = computeBootstrapTailCis(sample, 42, 400);
    expect(run1).toEqual(run2);
    expect(run1.var95Ci.low).toBeLessThanOrEqual(run1.var95Ci.median);
    expect(run1.var95Ci.median).toBeLessThanOrEqual(run1.var95Ci.high);
    expect(run1.cvar99Ci.median).toBeGreaterThanOrEqual(run1.var95Ci.median);
  });

  it('Invariant 22: Regime attribution partitions T - 1 bars exactly and conserves net PnL', () => {
    const curve: EquityPoint[] = Array.from({ length: 40 }, (_, i) => ({
      timestamp: 1_796_000_000 + i * 3600,
      iso: '2026-12-01T00:00:00Z',
      price: i > 20 ? 100 - (i - 20) * 3 : 100 + i * 1.2,
      grossEquity: 10_000 + i * 25,
      netEquity: 10_000 + (i <= 20 ? i * 30 : 600 - (i - 20) * 45),
      drawdownPct: 0,
    }));
    const regimes = computeRegimeAttribution(curve);
    const totalCount = regimes.reduce((a, r) => a + r.barCount, 0);
    const totalPnl = regimes.reduce((a, r) => a + r.netPnlUsd, 0);
    const expectedPnl = curve[curve.length - 1].netEquity - curve[0].netEquity;

    expect(totalCount).toBe(curve.length - 1);
    expect(totalPnl).toBeCloseTo(expectedPnl, 6);
  });

  it('Invariant 23: Parkinson, Garman-Klass & Yang-Zhang estimators stay finite and react to open jumps', () => {
    const calm = buildBars(60, 0.002, false);
    const jumpy = buildBars(60, 0.002, true);
    const calmProf = buildVolatilityProfile(calm);
    const jumpyProf = buildVolatilityProfile(jumpy);

    expect(calmProf.parkinsonPct).toBeGreaterThan(2);
    expect(calmProf.garmanKlassPct).toBeGreaterThan(2);
    expect(calmProf.yangZhangPct).toBeGreaterThan(2);
    expect(jumpyProf.yangZhangPct).toBeGreaterThan(calmProf.yangZhangPct);
  });

  it('Invariant 24: Break-Even sigma* solves LVR = Fee APR & locks Delta-Hedged Carry BOTH funding signs', () => {
    const be = computeBreakEvenVolatilityPct({
      effectiveRangeFeeAprPct: 80,
      clmmEfficiencyMultiplier: 4,
      timeInRangeProbPct: 80,
      realizedVolPct: 110,
    });
    expect(be.breakEvenVolPct).toBeGreaterThan(100);
    // Solve reverse check: (Eff * TIR * sigma*^2) / 8 === Fee APR (0.80)
    const sigmaStarDec = be.breakEvenVolPct / 100;
    const checkApr = ((4 * 0.8 * sigmaStarDec * sigmaStarDec) / 8) * 100;
    expect(checkApr).toBeCloseTo(80, 6);

    const posFund = computeDeltaHedgedLpCarry({
      effectiveRangeFeeAprPct: 80,
      expectedLvrCostHorizonPct: 3,
      rebalanceDragHorizonPct: 0.5,
      horizonDays: 30,
      perpAnnualFundingPct: 24, // Longs pay shorts -> +12% carry boost at 0.5x hedge
      perpVenue: 'Binance',
    });
    const negFund = computeDeltaHedgedLpCarry({
      effectiveRangeFeeAprPct: 80,
      expectedLvrCostHorizonPct: 3,
      rebalanceDragHorizonPct: 0.5,
      horizonDays: 30,
      perpAnnualFundingPct: -20, // Crowded shorts pay -> -10% carry drag at 0.5x hedge
      perpVenue: 'Hyperliquid',
    });

    expect(posFund.fundingCarryAprPct).toBeCloseTo(12, 6);
    expect(posFund.deltaHedgedCarryAprPct).toBeGreaterThan(posFund.unhedgedCarryAprPct);
    expect(negFund.fundingCarryAprPct).toBeCloseTo(-10, 6);
    expect(negFund.deltaHedgedCarryAprPct).toBeLessThan(negFund.unhedgedCarryAprPct);
  });

  it('Invariant 25: Crash-Tail correlation stays symmetric/bounded and Cross-DEX floors net spread after fees', () => {
    const days = 30;
    const mkDaily = (fn: (i: number) => number): OhlcvBar[] =>
      Array.from({ length: days }, (_, i) => {
        const px = 100 * Math.exp(fn(i));
        return {
          timestamp: 1_795_000_000 + i * 86_400,
          open: px,
          high: px * 1.01,
          low: px * 0.99,
          close: px,
          volume: 1_000_000,
        };
      });

    const sol = mkDaily((i) => (i % 4 === 0 ? -0.06 : 0.015) * (i + 1) * 0.1);
    const wif = mkDaily((i) => (i % 4 === 0 ? -0.1 : 0.025) * (i + 1) * 0.1);
    const nvdax = mkDaily((i) => 0.005 * Math.cos(i * 0.9));

    const corr = computeCorrelationAndTailMatrix([
      { symbol: 'SOL', isRwa: false, bars: sol },
      { symbol: 'WIF', isRwa: false, bars: wif },
      { symbol: 'NVDAx', isRwa: true, bars: nvdax },
    ]);

    expect(corr.pearsonMatrix[0][0]).toBe(1);
    const [, wifCorr, nvdaCorr] = corr.pearsonMatrix[0];
    if (wifCorr === null || nvdaCorr === null) throw new Error('Expected measured SOL peers');
    expect(corr.pearsonMatrix[1][0]).toBeCloseTo(wifCorr, 8);
    expect(Math.abs(nvdaCorr)).toBeLessThanOrEqual(1);
    expect(corr.bestDiversifierSymbol).toBe('NVDAx');

    const mockPool = (dex: string, px: number, feeBps: number, resUsd: number): SolanaPoolSummary => ({
      address: `${dex}Pool11111111111111111111111111111`,
      name: `SOL / USDC (${dex})`,
      dex,
      baseMint: 'So11111111111111111111111111111111111111112',
      quoteMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      baseSymbol: 'SOL',
      quoteSymbol: 'USDC',
      basePriceUsd: px,
      quotePriceUsd: 1,
      reserveUsd: resUsd,
      volume24hUsd: 1_000_000,
      volume1hUsd: 50_000,
      priceChange24hPct: 0,
      priceChange1hPct: 0,
      buys24h: 100,
      sells24h: 100,
      poolCreatedAt: null,
      feeTierBps: feeBps,
      isAnomalyFlagged: false,
    });

    const disc = scanCrossDexDislocations(
      [
        mockPool('orca', 100.0, 25, 2_000_000),
        mockPool('raydium', 100.2, 25, 2_000_000), // Gross 20 bps < 50+ fees => net 0!
      ],
      5_000
    );
    expect(disc).toHaveLength(1);
    expect(disc[0].grossSpreadBps).toBeCloseTo(20, 1);
    expect(disc[0].netExecutableSpreadBps).toBe(0);
    expect(disc[0].isNetExecutable).toBe(false);
  });

  it('separates 9 inactive rules from 9 real losses, neither is ROBUST', () => {
    const evaluate = (series: OhlcvBar[]) => runParameterSensitivityGrid('DecliningPool111', 'TEST / USDC', series, {
      strategy: 'ema_breakout',
      capitalUsd: 10_000,
      positionPct: 50,
      feeBps: 50,
      stopLossPct: 4,
      poolReserveUsd: 50_000,
      timeframeSeconds: 3600,
    });
    const inactive = evaluate(buildBars(120, -0.008, false));
    expect(inactive.cells).toHaveLength(9);
    expect(inactive.cells.every(c => c.tradeCount === 0 && c.oosNetReturnPct === null && c.oosSharpeRatio === null)).toBe(true);
    expect(inactive).toMatchObject({ fragilityStatus: 'N_A', positiveOosCount: null, stabilityScorePct: null });

    // A small initial rally on the held-out segment triggers real entries before the loss.
    let price = 100;
    const grid = evaluate(buildBars(120).map((bar, i) => {
      const open = price;
      price *= i >= 72 && i < 84 ? 1.003 : .992;
      return { ...bar, open, high: Math.max(open, price) * 1.018, low: Math.min(open, price) * .985, close: price };
    }));
    expect(grid.cells).toHaveLength(9);
    expect(grid.cells.every(c => c.tradeCount > 0 && c.oosNetReturnPct !== null && c.oosNetReturnPct < 0)).toBe(true);
    expect(grid.positiveOosCount).toBe(0);
    expect(grid.medianOosReturnPct).toBeLessThanOrEqual(0);
    expect(grid.fragilityStatus).toBe('UNPROFITABLE');
    expect(grid.stabilityScorePct).toBe(0);
  });
});
