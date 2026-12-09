import type { OhlcvBar } from '../shared/types';
import { buildExitLadder } from './ladder';
import { recommendTwapSplits } from './pacing';
import type {
  ExecutionDepthMatrixResult,
  ExecutionMatrixRow,
  SlippageTierPoint,
} from './types';

export const MATRIX_BENCHMARK_SYMBOLS = ['SOL', 'WIF', 'BONK', 'JUP', 'NVDAx'] as const;

export interface ExecutionMatrixAssetInput {
  symbol: string;
  name: string;
  mint: string;
  poolAddress: string;
  badge: string;
  isRwa: boolean;
  reserveUsd: number;
  poolVolume24hUsd: number;
  referencePriceUsd: number;
  crossVenueBasisBps: number;
  points: SlippageTierPoint[];
  barsHourly: OhlcvBar[];
  barsDaily?: OhlcvBar[];
}

export function classifyFillabilityTier(
  singleClipImpactBps: number
): ExecutionMatrixRow['fillabilityTier'] {
  if (singleClipImpactBps <= 15) return 'INSTITUTIONAL_DEEP';
  if (singleClipImpactBps <= 75) return 'MODERATE_TWAP';
  return 'THIN_TAIL';
}

export function buildExecutionDepthMatrix(
  inputs: ExecutionMatrixAssetInput[],
  orderSizeUsd: number,
  direction: 'buy' | 'sell'
): ExecutionDepthMatrixResult {
  const safeOrderUsd = Math.max(1_000, orderSizeUsd);

  const rawRows: Omit<ExecutionMatrixRow, 'rank'>[] = inputs.map((item) => {
    const twap = recommendTwapSplits(item.points, safeOrderUsd, 25);
    const { rows: ladder, pacing } = buildExitLadder(
      item.points,
      safeOrderUsd,
      twap.optimalSlices,
      {
        barsHourly: item.barsHourly,
        barsDaily: item.barsDaily || [],
        poolVolume24hUsd: item.poolVolume24hUsd,
        direction,
      }
    );

    const row1x = ladder.find((r) => r.clips === 1);
    const rowOpt = ladder.find((r) => r.clips === twap.optimalSlices) || row1x;

    const singleClipImpactBps = row1x?.estimatedSlippageBps ?? 0;
    const singleClipCostUsd = row1x?.totalSlippageCostUsd ?? 0;
    const optimalTwapImpactBps = rowOpt?.estimatedSlippageBps ?? singleClipImpactBps;
    const optimalTwapCostUsd = rowOpt?.totalSlippageCostUsd ?? singleClipCostUsd;
    const almgrenDrift90Usd = rowOpt?.almgrenDrift90Usd ?? 0;
    const netAllInCostBps =
      optimalTwapImpactBps + (almgrenDrift90Usd / safeOrderUsd) * 10_000 * 0.5;

    return {
      symbol: item.symbol,
      name: item.name,
      mint: item.mint,
      poolAddress: item.poolAddress,
      badge: item.badge,
      isRwa: item.isRwa,
      reserveUsd: item.reserveUsd,
      poolVolume24hUsd: item.poolVolume24hUsd,
      referencePriceUsd: item.referencePriceUsd,
      crossVenueBasisBps: item.crossVenueBasisBps,
      singleClipImpactBps,
      singleClipCostUsd,
      optimalSlices: twap.optimalSlices,
      optimalClipSizeUsd: rowOpt?.clipSizeUsd ?? safeOrderUsd / twap.optimalSlices,
      optimalTwapImpactBps,
      optimalTwapCostUsd,
      savingsUsd: Math.max(0, singleClipCostUsd - optimalTwapCostUsd),
      hourlyVolPct: pacing.hourlyVolPct,
      almgrenDrift90Usd,
      netAllInCostBps,
      fillabilityTier: classifyFillabilityTier(singleClipImpactBps),
    };
  });

  rawRows.sort((a, b) => {
    if (Math.abs(a.singleClipImpactBps - b.singleClipImpactBps) > 0.05) {
      return a.singleClipImpactBps - b.singleClipImpactBps;
    }
    if (Math.abs(a.optimalTwapImpactBps - b.optimalTwapImpactBps) > 0.05) {
      return a.optimalTwapImpactBps - b.optimalTwapImpactBps;
    }
    return b.reserveUsd - a.reserveUsd;
  });

  const rows: ExecutionMatrixRow[] = rawRows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  return {
    orderSizeUsd: safeOrderUsd,
    direction,
    rows,
    bestSymbol: rows[0]?.symbol || '—',
    worstSymbol: rows[rows.length - 1]?.symbol || '—',
    dispersionBps:
      rows.length >= 2
        ? Math.max(0, rows[rows.length - 1].singleClipImpactBps - rows[0].singleClipImpactBps)
        : 0,
  };
}
