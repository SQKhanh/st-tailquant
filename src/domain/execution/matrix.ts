import type { OhlcvBar } from '../shared/types';
import { buildExitLadder } from './ladder';
import { isClipUnroutable, recommendTwapSplits } from './pacing';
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
  singleClipImpactBps: number | null
): ExecutionMatrixRow['fillabilityTier'] {
  if (singleClipImpactBps === null) return 'UNROUTABLE';
  if (singleClipImpactBps > 5_000) return 'LIQUIDITY_EXHAUSTED';
  if (singleClipImpactBps >= 75) return 'THIN_TAIL';
  if (singleClipImpactBps >= 25) return 'MODERATE_TWAP';
  return 'INSTITUTIONAL_DEEP';
}

export function buildExecutionDepthMatrix(
  inputs: ExecutionMatrixAssetInput[],
  orderSizeUsd: number,
  direction: 'buy' | 'sell'
): ExecutionDepthMatrixResult {
  const safeOrderUsd = Math.max(1_000, orderSizeUsd);

  const rawRows: Omit<ExecutionMatrixRow, 'rank'>[] = inputs.map((item) => {
    const singleUnroutable = isClipUnroutable(item.points, safeOrderUsd);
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

    const singleClipImpactBps =
      singleUnroutable || !row1x || row1x.unroutable || row1x.estimatedSlippageBps === null
        ? null
        : row1x.estimatedSlippageBps;
    const singleClipCostUsd = singleClipImpactBps !== null ? (row1x?.totalSlippageCostUsd ?? 0) : 0;
    const optimalTwapImpactBps =
      rowOpt && !rowOpt.unroutable && rowOpt.estimatedSlippageBps !== null
        ? rowOpt.estimatedSlippageBps
        : singleClipImpactBps;
    const optimalTwapCostUsd = optimalTwapImpactBps !== null ? (rowOpt?.totalSlippageCostUsd ?? singleClipCostUsd) : 0;
    const almgrenDrift90Usd = rowOpt?.almgrenDrift90Usd ?? 0;
    const savingsUsd =
      singleClipImpactBps !== null && optimalTwapImpactBps !== null
        ? Math.min(safeOrderUsd, Math.max(0, singleClipCostUsd - optimalTwapCostUsd))
        : 0;
    const netAllInCostBps =
      (optimalTwapImpactBps ?? 10_000) + (almgrenDrift90Usd / safeOrderUsd) * 10_000 * 0.5;
    const fillabilityTier = classifyFillabilityTier(singleClipImpactBps);
    const status: ExecutionMatrixRow['status'] =
      singleClipImpactBps === null
        ? 'UNROUTABLE'
        : singleClipImpactBps > 5_000
          ? 'LIQUIDITY_EXHAUSTED'
          : 'ROUTABLE';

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
      optimalSlices: optimalTwapImpactBps === null ? 1 : twap.optimalSlices,
      optimalClipSizeUsd: rowOpt?.clipSizeUsd ?? safeOrderUsd / Math.max(1, twap.optimalSlices),
      optimalTwapImpactBps,
      optimalTwapCostUsd,
      savingsUsd,
      hourlyVolPct: pacing.hourlyVolPct,
      almgrenDrift90Usd,
      netAllInCostBps,
      status,
      fillabilityTier,
    };
  });

  rawRows.sort((a, b) => {
    if (a.singleClipImpactBps === null && b.singleClipImpactBps !== null) return 1;
    if (a.singleClipImpactBps !== null && b.singleClipImpactBps === null) return -1;
    if (a.singleClipImpactBps !== null && b.singleClipImpactBps !== null) {
      if (Math.abs(a.singleClipImpactBps - b.singleClipImpactBps) > 0.05) {
        return a.singleClipImpactBps - b.singleClipImpactBps;
      }
    }
    const optA = a.optimalTwapImpactBps ?? 100_000;
    const optB = b.optimalTwapImpactBps ?? 100_000;
    if (Math.abs(optA - optB) > 0.05) return optA - optB;
    return b.reserveUsd - a.reserveUsd;
  });

  const rows: ExecutionMatrixRow[] = rawRows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  const routableRows = rows.filter(
    (r): r is ExecutionMatrixRow & { singleClipImpactBps: number } =>
      r.status !== 'UNROUTABLE' && r.singleClipImpactBps !== null
  );
  return {
    orderSizeUsd: safeOrderUsd,
    direction,
    rows,
    bestSymbol: routableRows[0]?.symbol || '—',
    worstSymbol: routableRows[routableRows.length - 1]?.symbol || '—',
    dispersionBps:
      routableRows.length >= 2
        ? Math.max(
            0,
            routableRows[routableRows.length - 1].singleClipImpactBps -
              routableRows[0].singleClipImpactBps
          )
        : 0,
  };
}
