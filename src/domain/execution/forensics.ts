import type { OhlcvBar } from '../shared/types';
import { computeDynamicSlippageBps } from '../backtest/friction';

export interface WalletSwapPrint {
  txHash: string;
  blockTimestamp: string;
  timestampSec: number;
  poolAddress: string;
  poolDex: string;
  kind: 'buy' | 'sell';
  fromTokenAddress: string;
  toTokenAddress: string;
  fromAmount: number;
  toAmount: number;
  priceFromUsd: number;
  priceToUsd: number;
  volumeUsd: number;
  isAnomalous: boolean;
}

export interface ForensicPoolMeta {
  address: string;
  name: string;
  dex: string;
  baseMint: string;
  quoteMint: string;
  reserveUsd: number;
}

export type ForensicBenchmarkSource =
  | 'OHLCV 1m Arrival'
  | 'OHLCV 1h Arrival'
  | 'Cross-Pool Mid'
  | 'Unbenchmarked';

export interface ForensicFillAudit {
  txHash: string;
  timestampIso: string;
  poolAddress: string;
  poolName: string;
  poolDex: string;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  fillPriceUsd: number;
  benchmarkPriceUsd: number;
  shortfallBps: number;
  shortfallUsd: number;
  poolReserveUsd: number;
  estimatedSaved4xUsd: number;
  estimatedSaved10xUsd: number;
  benchmarkSource: ForensicBenchmarkSource;
}

export interface ForensicVenueSummary {
  poolDex: string;
  swapCount: number;
  benchmarkedCount: number;
  volumeUsd: number;
  shortfallUsd: number;
  avgShortfallBps: number;
  estimatedSaved4xUsd: number;
  estimatedSaved10xUsd: number;
}

export interface WalletExecutionForensicsReport {
  address: string;
  totalSwapCount: number;
  anomalousSkippedCount: number;
  benchmarkedSwapCount: number;
  hasNoSwaps: boolean;
  zeroReason: string;
  totalRealizedVolumeUsd: number;
  benchmarkedVolumeUsd: number;
  totalHiddenShortfallUsd: number;
  meanShortfallBps: number;
  medianShortfallBps: number;
  estimatedTwap4xSavingsUsd: number;
  estimatedTwap10xSavingsUsd: number;
  worstFills: ForensicFillAudit[];
  byVenue: ForensicVenueSummary[];
  fills: ForensicFillAudit[];
}

function findBarBenchmark(
  bars: OhlcvBar[] | undefined,
  fillTs: number,
  fillPriceUsd: number,
  maxLagSec: number
): number | null {
  if (!bars || bars.length === 0 || !(fillPriceUsd > 0)) return null;
  let candidateIdx = -1;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].timestamp <= fillTs) candidateIdx = i;
    else break;
  }
  if (candidateIdx < 0) candidateIdx = 0;
  const bar = bars[candidateIdx];
  if (Math.abs(fillTs - bar.timestamp) > maxLagSec) return null;

  let ref =
    Math.abs(bar.open - fillPriceUsd) > fillPriceUsd * 1e-6
      ? bar.open
      : candidateIdx > 0
        ? bars[candidateIdx - 1].close
        : (bar.open + bar.high + bar.low + bar.close) / 4;
  if (!(ref > 0)) ref = bar.close;
  const ratio = fillPriceUsd / ref;
  if (!Number.isFinite(ratio) || ratio < 0.1 || ratio > 10) return null;
  return ref;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Audit historical DEX swap fills against OHLCV arrival prices and estimate TWAP split savings. */
export function auditWalletExecutionForensics(params: {
  address: string;
  swaps: WalletSwapPrint[];
  poolsByAddress: Record<string, ForensicPoolMeta>;
  minuteOhlcvByPool: Record<string, OhlcvBar[]>;
  hourOhlcvByPool: Record<string, OhlcvBar[]>;
  crossPoolMidByBaseMint?: Record<string, number>;
}): WalletExecutionForensicsReport {
  const { address, swaps, poolsByAddress, minuteOhlcvByPool, hourOhlcvByPool } = params;
  const crossMid = params.crossPoolMidByBaseMint ?? {};
  let anomalousSkippedCount = 0;
  const validSwaps = swaps.filter((t) => {
    if (t.isAnomalous || !(t.volumeUsd > 0)) {
      anomalousSkippedCount += 1;
      return false;
    }
    return true;
  });

  if (validSwaps.length === 0) {
    return {
      address,
      totalSwapCount: 0,
      anomalousSkippedCount,
      benchmarkedSwapCount: 0,
      hasNoSwaps: true,
      zeroReason: 'No Indexed DEX Swap History',
      totalRealizedVolumeUsd: 0,
      benchmarkedVolumeUsd: 0,
      totalHiddenShortfallUsd: 0,
      meanShortfallBps: 0,
      medianShortfallBps: 0,
      estimatedTwap4xSavingsUsd: 0,
      estimatedTwap10xSavingsUsd: 0,
      worstFills: [],
      byVenue: [],
      fills: [],
    };
  }

  const fills: ForensicFillAudit[] = validSwaps.map((t) => {
    const meta = poolsByAddress[t.poolAddress];
    const poolName = meta?.name || `Pool ${t.poolAddress.slice(0, 6)}...`;
    const reserveUsd = meta?.reserveUsd ?? 0;
    const isBaseSell = meta ? t.fromTokenAddress === meta.baseMint : t.kind === 'sell';
    const baseMint = meta?.baseMint || (isBaseSell ? t.fromTokenAddress : t.toTokenAddress);
    const fillPriceUsd = isBaseSell ? t.priceFromUsd : t.priceToUsd;
    const direction: 'buy' | 'sell' = isBaseSell ? 'sell' : 'buy';

    let benchmarkSource: ForensicBenchmarkSource = 'Unbenchmarked';
    let benchmarkPriceUsd = fillPriceUsd;
    const mRef = findBarBenchmark(minuteOhlcvByPool[t.poolAddress], t.timestampSec, fillPriceUsd, 180);
    if (mRef !== null) {
      benchmarkPriceUsd = mRef;
      benchmarkSource = 'OHLCV 1m Arrival';
    } else {
      const hRef = findBarBenchmark(hourOhlcvByPool[t.poolAddress], t.timestampSec, fillPriceUsd, 7_200);
      if (hRef !== null) {
        benchmarkPriceUsd = hRef;
        benchmarkSource = 'OHLCV 1h Arrival';
      } else if (crossMid[baseMint] && crossMid[baseMint] > 0) {
        const ratio = fillPriceUsd / crossMid[baseMint];
        if (ratio >= 0.25 && ratio <= 4) {
          benchmarkPriceUsd = crossMid[baseMint];
          benchmarkSource = 'Cross-Pool Mid';
        }
      }
    }

    let shortfallBps = 0;
    if (benchmarkSource !== 'Unbenchmarked' && benchmarkPriceUsd > 0 && fillPriceUsd > 0) {
      const rawBps =
        direction === 'buy'
          ? ((fillPriceUsd - benchmarkPriceUsd) / benchmarkPriceUsd) * 10_000
          : ((benchmarkPriceUsd - fillPriceUsd) / benchmarkPriceUsd) * 10_000;
      shortfallBps = Math.max(-500, Math.min(10_000, rawBps));
    }
    const shortfallUsd =
      benchmarkSource === 'Unbenchmarked' ? 0 : (t.volumeUsd * shortfallBps) / 10_000;

    let estimatedSaved4xUsd = 0;
    let estimatedSaved10xUsd = 0;
    if (reserveUsd > 0 && t.volumeUsd > 0) {
      const bps1x = computeDynamicSlippageBps(t.volumeUsd, reserveUsd);
      const bps4x = computeDynamicSlippageBps(t.volumeUsd / 4, reserveUsd);
      const bps10x = computeDynamicSlippageBps(t.volumeUsd / 10, reserveUsd);
      estimatedSaved4xUsd = Math.min(t.volumeUsd, (t.volumeUsd * Math.max(0, bps1x - bps4x)) / 10_000);
      estimatedSaved10xUsd = Math.min(t.volumeUsd, (t.volumeUsd * Math.max(0, bps1x - bps10x)) / 10_000);
    }

    return {
      txHash: t.txHash,
      timestampIso: t.blockTimestamp,
      poolAddress: t.poolAddress,
      poolName,
      poolDex: t.poolDex || meta?.dex || 'dex',
      kind: direction,
      volumeUsd: t.volumeUsd,
      fillPriceUsd,
      benchmarkPriceUsd,
      shortfallBps,
      shortfallUsd,
      poolReserveUsd: reserveUsd,
      estimatedSaved4xUsd,
      estimatedSaved10xUsd,
      benchmarkSource,
    };
  });

  const benchmarked = fills.filter((f) => f.benchmarkSource !== 'Unbenchmarked');
  const totalRealizedVolumeUsd = fills.reduce((s, f) => s + f.volumeUsd, 0);
  const benchmarkedVolumeUsd = benchmarked.reduce((s, f) => s + f.volumeUsd, 0);
  const totalHiddenShortfallUsd = benchmarked.reduce((s, f) => s + f.shortfallUsd, 0);
  const meanShortfallBps =
    benchmarkedVolumeUsd > 0
      ? (totalHiddenShortfallUsd / benchmarkedVolumeUsd) * 10_000
      : benchmarked.length > 0
        ? benchmarked.reduce((s, f) => s + f.shortfallBps, 0) / benchmarked.length
        : 0;
  const medianShortfallBps = medianOf(benchmarked.map((f) => f.shortfallBps));
  const estimatedTwap4xSavingsUsd = fills.reduce((s, f) => s + f.estimatedSaved4xUsd, 0);
  const estimatedTwap10xSavingsUsd = fills.reduce((s, f) => s + f.estimatedSaved10xUsd, 0);

  const worstFills = [...benchmarked]
    .sort((a, b) => b.shortfallUsd - a.shortfallUsd || b.shortfallBps - a.shortfallBps)
    .slice(0, 5);

  const venueMap = new Map<string, ForensicVenueSummary>();
  for (const f of fills) {
    const existing = venueMap.get(f.poolDex) ?? {
      poolDex: f.poolDex,
      swapCount: 0,
      benchmarkedCount: 0,
      volumeUsd: 0,
      shortfallUsd: 0,
      avgShortfallBps: 0,
      estimatedSaved4xUsd: 0,
      estimatedSaved10xUsd: 0,
    };
    existing.swapCount += 1;
    if (f.benchmarkSource !== 'Unbenchmarked') {
      existing.benchmarkedCount += 1;
      existing.shortfallUsd += f.shortfallUsd;
    }
    existing.volumeUsd += f.volumeUsd;
    existing.estimatedSaved4xUsd += f.estimatedSaved4xUsd;
    existing.estimatedSaved10xUsd += f.estimatedSaved10xUsd;
    venueMap.set(f.poolDex, existing);
  }
  const byVenue = Array.from(venueMap.values())
    .map((v) => ({
      ...v,
      avgShortfallBps: v.volumeUsd > 0 ? (v.shortfallUsd / v.volumeUsd) * 10_000 : 0,
    }))
    .sort((a, b) => b.volumeUsd - a.volumeUsd)
    .slice(0, 8);

  return {
    address,
    totalSwapCount: fills.length,
    anomalousSkippedCount,
    benchmarkedSwapCount: benchmarked.length,
    hasNoSwaps: false,
    zeroReason: '',
    totalRealizedVolumeUsd,
    benchmarkedVolumeUsd,
    totalHiddenShortfallUsd,
    meanShortfallBps,
    medianShortfallBps,
    estimatedTwap4xSavingsUsd,
    estimatedTwap10xSavingsUsd,
    worstFills,
    byVenue,
    fills: fills.slice(0, 30),
  };
}
