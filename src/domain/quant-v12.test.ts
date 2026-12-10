import { describe, expect, it } from 'vitest';
import { auditWalletExecutionForensics } from './execution/forensics';
import { buildWalletForensicsCsv } from './export/serializers';
import { buildRangeWidthFrontier, simulateEmpiricalLpPathReplay } from './lp/path-replay';
import { buildPermalinkSearchString, parsePermalinkSearchParams } from './shared/permalink';
import { PRESET_POOLS, SOL_MINT, USDC_MINT } from './shared/presets';
import type { OhlcvBar } from './shared/types';

function makeOscillatingPairBars(count: number, amp = 0.015): OhlcvBar[] {
  const baseTs = 1_795_000_000;
  return Array.from({ length: count }, (_, idx) => {
    const close = 1.0 + amp * Math.sin(idx / 5);
    const prev = idx === 0 ? 1.0 : 1.0 + amp * Math.sin((idx - 1) / 5);
    return {
      timestamp: baseTs + idx * 3600,
      open: prev,
      high: Math.max(prev, close) * 1.004,
      low: Math.min(prev, close) * 0.996,
      close,
      volume: 100_000,
    };
  });
}

describe('TailQuant v12.0 Wave 1 Quant Engines (Forensics, Empirical LP Frontier, Permalinks)', () => {
  it('Execution Forensics: handles zero swaps honestly and audits real Implementation Shortfall + Worst-5 + 4x/10x TWAP', () => {
    const empty = auditWalletExecutionForensics({
      address: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
      swaps: [],
      poolsByAddress: {},
      minuteOhlcvByPool: {},
      hourOhlcvByPool: {},
    });
    expect(empty.hasNoSwaps).toBe(true);
    expect(empty.zeroReason).toBe('No Indexed DEX Swap History');
    expect(empty.totalRealizedVolumeUsd).toBe(0);

    const poolAddr = PRESET_POOLS[0].address;
    const minBars: OhlcvBar[] = [
      { timestamp: 1_796_909_700, open: 100, high: 102, low: 99, close: 101.5, volume: 500_000 },
      { timestamp: 1_796_909_760, open: 101.5, high: 104, low: 101, close: 103, volume: 400_000 },
    ];

    const report = auditWalletExecutionForensics({
      address: 'AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK',
      swaps: [
        {
          // Wallet buys base (SOL) at 101.50 vs 100.00 arrival open -> +150 bps shortfall
          txHash: 'tx-buy-slip',
          blockTimestamp: '2026-12-10T13:35:30Z',
          timestampSec: 1_796_909_730,
          poolAddress: poolAddr,
          poolDex: 'orca',
          kind: 'buy',
          fromTokenAddress: USDC_MINT,
          toTokenAddress: SOL_MINT,
          fromAmount: 10_000,
          toAmount: 98.52,
          priceFromUsd: 1,
          priceToUsd: 101.5,
          volumeUsd: 10_000,
          isAnomalous: false,
        },
        {
          // Wallet sells base (SOL) at 99.50 vs 101.50 arrival open -> +197.04 bps shortfall
          txHash: 'tx-sell-slip',
          blockTimestamp: '2026-12-10T13:36:15Z',
          timestampSec: 1_796_909_775,
          poolAddress: poolAddr,
          poolDex: 'meteora',
          kind: 'sell',
          fromTokenAddress: SOL_MINT,
          toTokenAddress: USDC_MINT,
          fromAmount: 100,
          toAmount: 9_950,
          priceFromUsd: 99.5,
          priceToUsd: 1,
          volumeUsd: 10_000,
          isAnomalous: false,
        },
        {
          // Anomalous zero/flagged trade skipped
          txHash: 'tx-anom',
          blockTimestamp: '2026-12-10T13:37:00Z',
          timestampSec: 1_796_909_820,
          poolAddress: poolAddr,
          poolDex: 'orca',
          kind: 'buy',
          fromTokenAddress: USDC_MINT,
          toTokenAddress: SOL_MINT,
          fromAmount: 1,
          toAmount: 1,
          priceFromUsd: 1,
          priceToUsd: 999999,
          volumeUsd: 5_000,
          isAnomalous: true,
        },
      ],
      poolsByAddress: {
        [poolAddr]: {
          address: poolAddr,
          name: '=CMD() / SOL',
          dex: 'orca',
          baseMint: SOL_MINT,
          quoteMint: USDC_MINT,
          reserveUsd: 100_000,
        },
      },
      minuteOhlcvByPool: { [poolAddr]: minBars },
      hourOhlcvByPool: {},
    });

    expect(report.hasNoSwaps).toBe(false);
    expect(report.anomalousSkippedCount).toBe(1);
    expect(report.totalSwapCount).toBe(2);
    expect(report.benchmarkedSwapCount).toBe(2);
    expect(report.totalRealizedVolumeUsd).toBeCloseTo(20_000, 2);
    expect(report.worstFills[0].txHash).toBe('tx-sell-slip');
    expect(report.worstFills[0].shortfallBps).toBeCloseTo(197.04, 1);
    expect(report.totalHiddenShortfallUsd).toBeGreaterThan(340);
    expect(report.byVenue.length).toBe(2);
    expect(report.estimatedTwap4xSavingsUsd).toBeGreaterThan(0);
    expect(report.estimatedTwap4xSavingsUsd).toBeLessThanOrEqual(20_000);

    const csv = buildWalletForensicsCsv(report);
    expect(csv).toContain("'=CMD() / SOL");
    expect(csv).toContain('OHLCV 1m Arrival');
  });

  it('Empirical LP Path Replay & Range-Width Frontier: enforces OOR 0% carry, Initial HODL IL parity & pair-ratio frontier optimality', () => {
    const jitoPairBars = makeOscillatingPairBars(720, 0.015);

    // Out-of-Range [+10% / +40%] never reached by ±1.5% JitoSOL/SOL pair path -> strictly $0 fee & $0 LVR
    const oorReplay = simulateEmpiricalLpPathReplay({
      bars: jitoPairBars,
      lowerRatio: 1.1,
      upperRatio: 1.4,
      capitalUsd: 10_000,
      fullRangeFeeAprPct: 24,
      feeTierBps: 5,
      reserveUsd: 5_000_000,
      horizonDays: 30,
    });
    expect(oorReplay.actualTimeInRangePct).toBe(0);
    expect(oorReplay.empiricalFeeEarnedUsd).toBe(0);
    expect(oorReplay.empiricalLvrBleedUsd).toBe(0);
    expect(oorReplay.rebalanceTriggerCount).toBe(0);
    expect(oorReplay.rebalanceSlippageCostUsd).toBe(0);

    // In-Range [-20% / +25%] holds exact Initial-Composition HODL - CLMM Principal = IL identity
    const activeReplay = simulateEmpiricalLpPathReplay({
      bars: jitoPairBars,
      lowerRatio: 0.8,
      upperRatio: 1.25,
      capitalUsd: 10_000,
      fullRangeFeeAprPct: 24,
      feeTierBps: 5,
      reserveUsd: 5_000_000,
      horizonDays: 30,
    });
    expect(activeReplay.actualTimeInRangePct).toBe(100);
    expect(activeReplay.empiricalFeeEarnedUsd).toBeGreaterThan(0);
    expect(activeReplay.finalClmmPrincipalUsd - activeReplay.initialHodlValueUsd).toBeCloseTo(
      activeReplay.realizedIlUsd,
      4
    );

    // Frontier over tight ±1.5% pair-ratio JitoSOL/SOL series favors concentrated ±2% over wide Full-Range
    const frontier = buildRangeWidthFrontier({
      bars: jitoPairBars,
      capitalUsd: 10_000,
      fullRangeFeeAprPct: 24,
      feeTierBps: 5,
      reserveUsd: 5_000_000,
      horizonDays: 30,
    });
    expect(frontier.rows).toHaveLength(5);
    expect(frontier.rows.filter((r) => r.isOptimal)).toHaveLength(1);
    const optRow = frontier.rows.find((r) => r.isOptimal)!;
    expect(optRow.widthLabel).toBe(frontier.optimalWidthLabel);
    for (const r of frontier.rows) {
      expect(optRow.netFrontierAprPct).toBeGreaterThanOrEqual(r.netFrontierAprPct);
    }
  });

  it('Bookmarkable Quant Permalinks: serializes round-trips cleanly and blocks XSS/NaN/invalid-Base58/inverted ranges', () => {
    const valid = {
      tab: 'lp' as const,
      mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
      lower: -10,
      upper: 15,
      cap: 25_000,
      horizon: 30 as const,
    };
    const qs = buildPermalinkSearchString(valid);
    expect(qs).toContain('tab=lp');
    expect(qs).toContain('mint=J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn');

    const parsed = parsePermalinkSearchParams(qs);
    expect(parsed).toEqual(valid);

    // Hostile XSS / NaN / broken range / short-key Base58 payloads dropped cleanly
    const hostile = parsePermalinkSearchParams(
      '?tab=<script>alert(1)</script>&mint=shortmint123&address=javascript:alert(1)&cap=NaN&sizeUsd=99999999&lower=40&upper=10&dir=hack&strategy=fake'
    );
    expect(hostile).toEqual({});
  });
});
