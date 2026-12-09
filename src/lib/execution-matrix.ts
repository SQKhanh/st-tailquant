import { buildExitLadder, recommendTwapSplits } from './execution';
import type {
  ExecutionDepthMatrixResult,
  ExecutionMatrixRow,
  OhlcvBar,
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

/**
 * Computes side-by-side live Jupiter execution depth, optimal TWAP slice count,
 * 90% Almgren-Chriss drift exposure, and immediate fillability ranking across
 * multiple Solana assets at a uniform order notional.
 */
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
    const optimalSlices = twap.optimalSlices;
    const optimalClipSizeUsd = rowOpt?.clipSizeUsd ?? safeOrderUsd / optimalSlices;
    const optimalTwapImpactBps = rowOpt?.estimatedSlippageBps ?? singleClipImpactBps;
    const optimalTwapCostUsd = rowOpt?.totalSlippageCostUsd ?? singleClipCostUsd;
    const savingsUsd = Math.max(0, singleClipCostUsd - optimalTwapCostUsd);
    const almgrenDrift90Usd = rowOpt?.almgrenDrift90Usd ?? 0;
    const driftAsBps = (almgrenDrift90Usd / safeOrderUsd) * 10_000;
    const netAllInCostBps = optimalTwapImpactBps + driftAsBps * 0.5;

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
      optimalSlices,
      optimalClipSizeUsd,
      optimalTwapImpactBps,
      optimalTwapCostUsd,
      savingsUsd,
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

  const rows: ExecutionMatrixRow[] = rawRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const bestSymbol = rows[0]?.symbol || '—';
  const worstSymbol = rows[rows.length - 1]?.symbol || '—';
  const dispersionBps =
    rows.length >= 2
      ? Math.max(0, rows[rows.length - 1].singleClipImpactBps - rows[0].singleClipImpactBps)
      : 0;

  return {
    orderSizeUsd: safeOrderUsd,
    direction,
    rows,
    bestSymbol,
    worstSymbol,
    dispersionBps,
  };
}
