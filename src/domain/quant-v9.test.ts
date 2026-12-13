import { describe, expect, it } from 'vitest';
import { runBasketBacktest } from './backtest/basket';
import { analyzeDerivativesDivergence } from './execution/flow-derivatives';
import { buildWalletRiskReport } from './portfolio/risk-engine';
import {
  computeSingleStressScenario,
  computeWalletStressScenarios,
} from './portfolio/stress';
import { formatSignedUsd } from './shared/format';
import { SOL_MINT, USDC_MINT } from './shared/presets';
import { getThemeControlAttrs } from './shared/theme';
import type { OhlcvBar, SolanaPoolSummary } from './shared/types';
import { parseBoundedNumber } from './shared/validation-ui';

function mkDailyBars(startIso: string, days: number, closeFn: (i: number) => number): OhlcvBar[] {
  const startSec = Math.floor(Date.parse(startIso) / 1000);
  return Array.from({ length: days }, (_, i) => {
    const c = Math.max(0.0001, closeFn(i));
    return {
      timestamp: startSec + i * 86_400,
      open: c,
      high: c * 1.02,
      low: c * 0.98,
      close: c,
      volume: 100_000,
    };
  });
}

describe('TailQuant v9.1 Audit Remediation Invariants (26–30)', () => {
  it('Invariant 26: 98.3% illiquid wallet (11111111... profile) enforces 0 <= Post <= TrueExit <= PaperNAV', () => {
    const report = buildWalletRiskReport('11111111111111111111111111111111', 5, [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Wrapped SOL',
        uiAmount: 5,
        priceUsd: 62,
        poolReserveUsd: 15_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      {
        mint: USDC_MINT,
        symbol: 'USDC',
        name: 'USDC',
        uiAmount: 12_000,
        priceUsd: 1,
        poolReserveUsd: 50_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      {
        mint: 'IlliquidMicroMeme111111111111111111111111111',
        symbol: 'MEGA_THIN',
        name: 'Thin Microcap',
        uiAmount: 757_740,
        priceUsd: 1,
        poolReserveUsd: 15_000, // Impact >> 100% -> 90% exit haircut today!
        mintAuthorityActive: true,
        freezeAuthorityActive: false,
        measuredBeta: 1.45,
      },
    ]);

    expect(report.totalValueUsd).toBeGreaterThan(750_000);
    expect(report.trueExitValueUsd).toBeLessThan(120_000);

    const scenarios = computeWalletStressScenarios(report);
    expect(scenarios).toHaveLength(3);
    for (const sc of scenarios) {
      expect(sc.postShockUsd).toBeGreaterThanOrEqual(0);
      expect(sc.postShockUsd).toBeLessThanOrEqual(report.trueExitValueUsd);
      expect(sc.postShockUsd).toBeLessThanOrEqual(report.totalValueUsd);
      expect(sc.drawdownVsExitUsd).toBeCloseTo(report.trueExitValueUsd - sc.postShockUsd, 6);
    }

    // Severe Tail Stress (-50%) strictly deeper than -30% and -25% + 2x Freeze
    expect(scenarios[2].postShockUsd).toBeLessThan(scenarios[0].postShockUsd);
    expect(scenarios[2].postShockUsd).toBeLessThan(scenarios[1].postShockUsd);

    // 2x Freeze at same -25% shock strictly cuts realizable exit below 1x un-frozen
    const noFreeze25 = computeSingleStressScenario(report, {
      id: 'nf',
      label: 'nf',
      description: 'nf',
      solShock: -0.25,
      freezeFactor: 1.0,
    });
    expect(scenarios[1].postShockUsd).toBeLessThan(noFreeze25.postShockUsd);
  });

  it('Invariant 27: Cohort timeline runs through latest active date (2026-12-09) & Asset B&H Gap matches table exact', () => {
    const deadPool: SolanaPoolSummary = {
      address: 'DeadPool11111111111111111111111111111111111',
      name: 'DEAD / SOL',
      dex: 'raydium',
      baseMint: 'DeadMint111',
      quoteMint: SOL_MINT,
      baseSymbol: 'DEAD',
      quoteSymbol: 'SOL',
      basePriceUsd: 0.001,
      quotePriceUsd: 62,
      reserveUsd: 1_500,
      volume24hUsd: 0,
      volume1hUsd: 0,
      priceChange24hPct: 0,
      priceChange1hPct: 0,
      buys24h: 0,
      sells24h: 0,
      poolCreatedAt: null,
      feeTierBps: 25,
      isAnomalyFlagged: false,
      category: 'delisted_dead',
      cohortStatus: 'DEAD_DELISTED',
      isInactiveSource: true,
    };
    const livePool: SolanaPoolSummary = {
      ...deadPool,
      address: 'LivePool11111111111111111111111111111111111',
      name: 'LIVE / USDC',
      category: 'bluechip',
      cohortStatus: 'SURVIVOR',
      isInactiveSource: false,
      reserveUsd: 10_000_000,
    };

    // Dead pool has MORE bars (120) ending Nov 25; live pool has FEWER bars (30) ending Dec 09
    const deadBars = mkDailyBars('2026-07-28T00:00:00Z', 120, (i) => 10 * Math.exp(-0.04 * i));
    const liveBars = mkDailyBars('2026-11-10T00:00:00Z', 30, (i) => 50 * Math.exp(0.02 * i));

    const basket = runBasketBacktest(
      [
        { pool: deadPool, bars: deadBars },
        { pool: livePool, bars: liveBars },
      ],
      {
        strategy: 'ema_breakout',
        capitalUsd: 10_000,
        positionPct: 50,
        feeBps: 25,
        stopLossPct: 8,
        timeframeSeconds: 86_400,
      }
    );

    const lastPt = basket.combinedEquityCurve[basket.combinedEquityCurve.length - 1];
    expect(lastPt.iso.slice(0, 10)).toBe('2026-12-09');
    expect(basket.assetSurvivorshipGapPct).toBeCloseTo(
      basket.survivorAssetReturnPct! - basket.unbiasedAssetReturnPct,
      10
    );
  });

  it('Invariant 28: formatSignedUsd never outputs "+-$" and parseBoundedNumber rejects <= 0 / NaN / overflow', () => {
    for (const val of [-607.7, -1250, -0.004, 0, -0, 0.004, 42.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const s = formatSignedUsd(val);
      expect(s).not.toContain('+-');
      expect(s).not.toContain('-0.00');
    }
    expect(formatSignedUsd(-607.7)).toBe('-$607.70');
    expect(formatSignedUsd(607.7)).toBe('+$607.70');
    expect(formatSignedUsd(-0.002)).toBe('$0.00');

    expect(parseBoundedNumber('-1000', 100, 100_000_000, 'LP Deposit', '$').valid).toBe(false);
    expect(parseBoundedNumber('0', 100, 100_000_000, 'Capital', '$').valid).toBe(false);
    expect(parseBoundedNumber('999999999999', 100, 100_000_000, 'Capital', '$').valid).toBe(false);
    expect(parseBoundedNumber('15000', 0, 500, 'Fee', ' bps').valid).toBe(false);
    expect(parseBoundedNumber('10000', 100, 100_000_000, 'LP Deposit', '$')).toMatchObject({
      valid: true,
      clampedValue: 10_000,
    });
  });

  it('Invariant 29: ThemeToggle aria-pressed aligns strictly with Light Paper active state', () => {
    const darkState = getThemeControlAttrs('dark');
    expect(darkState.ariaPressed).toBe(false);
    expect(darkState.visibleLabel).toBe('Light');
    expect(darkState.nextTheme).toBe('light');
    expect(darkState.ariaLabel).toBe('Switch to Light Paper theme');

    const lightState = getThemeControlAttrs('light');
    expect(lightState.ariaPressed).toBe(true);
    expect(lightState.visibleLabel).toBe('Dark');
    expect(lightState.nextTheme).toBe('dark');
    expect(lightState.ariaLabel).toBe('Switch to Dark Void theme');
  });

  it('Invariant 30: Perps divergence normalizes 1000x/XYZ contracts & blocks cross-asset spot contamination', () => {
    const tickers = [
      {
        market: 'Bitget Futures',
        symbol: 'SOLUSDT',
        price: 62.1,
        index: 62.0,
        funding_rate: 0.00012,
        open_interest: 120_000_000,
        volume_24h: 450_000_000,
        contract_type: 'perpetual',
      },
      {
        market: 'Binance Futures',
        symbol: '1000BONKUSDT',
        price: 0.00552,
        index: 0.0055,
        funding_rate: 0.0002,
        open_interest: 35_000_000,
        volume_24h: 80_000_000,
        contract_type: 'perpetual',
      },
      {
        market: 'Hyperliquid',
        symbol: 'XYZ:NVDAUSDT',
        price: 186.1,
        index: 186.0,
        funding_rate: 0.0001,
        open_interest: 8_000_000,
        volume_24h: 22_000_000,
        contract_type: 'perpetual',
      },
    ];

    // 1. 1000BONKUSDT automatically scales down by 1000x vs BONK spot ($0.0000055)
    const bonkReport = analyzeDerivativesDivergence(tickers, 'BONK', 0.0000055);
    expect(bonkReport.venueCount).toBe(1);
    expect(Math.abs(bonkReport.avgDexBasisBps)).toBeLessThan(150);

    // 2. Missing JUP contract yields 0 direct venues cleanly (does NOT match SOLUSDT)
    const jupReport = analyzeDerivativesDivergence(tickers, 'JUP', 0.205);
    expect(jupReport.venueCount).toBe(0);

    // 3. Cross-asset contamination guard rejects SOLUSDT if mismatched spot ($0.20) is passed
    const contaminated = analyzeDerivativesDivergence(tickers, 'SOL', 0.205);
    expect(contaminated.venueCount).toBe(0);
    expect(contaminated.avgDexBasisBps).toBe(0);

    // 4. Matched SOL benchmark uses SOL spot cleanly (not +3,000,000 bps)
    const solReport = analyzeDerivativesDivergence(tickers, 'SOL', 62.0);
    expect(solReport.venueCount).toBe(1);
    expect(Math.abs(solReport.avgDexBasisBps)).toBeLessThan(50);

    // 5. XYZ:NVDAUSDT strips HIP-3 prefix cleanly for NVDA, while NVDAx rejects fake CEX stock perps (v11.0 Blocker #3)
    const nvdaReport = analyzeDerivativesDivergence(tickers, 'NVDA', 185.9);
    expect(nvdaReport.venueCount).toBe(1);
    expect(Math.abs(nvdaReport.avgDexBasisBps)).toBeLessThan(50);
    const nvdaXStockReport = analyzeDerivativesDivergence(tickers, 'NVDAx', 185.9);
    expect(nvdaXStockReport.venueCount).toBe(0);
  });
});
