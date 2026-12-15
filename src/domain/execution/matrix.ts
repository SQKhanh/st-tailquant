import type { OhlcvBar } from '../shared/types';
import { buildExitLadder } from './ladder';
import { isClipUnroutable, recommendTwapSplits, signedImpactDeltaUsd } from './pacing';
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
  referencePriceUsd: number | null;
  unavailableReason?: ExecutionMatrixRow['unavailableReason'];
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
  if (!Number.isSafeInteger(orderSizeUsd) || orderSizeUsd < 100 || orderSizeUsd > 5_000_000) {
    throw new RangeError('Order size must be a whole dollar amount from 100 to 5,000,000');
  }

  const rawRows: Omit<ExecutionMatrixRow, 'rank'>[] = inputs.map((item) => {
    // A missing reference is not a $1 asset or evidence of an illiquid market.
    const referencePriceUsd = item.referencePriceUsd !== null && Number.isFinite(item.referencePriceUsd) &&
      item.referencePriceUsd > 0 ? item.referencePriceUsd : null;
    const unavailableReason = item.unavailableReason ?? (referencePriceUsd === null ? 'Reference unavailable' : undefined);
    const points = unavailableReason ? [] : item.points;
    const singleUnroutable = isClipUnroutable(points, orderSizeUsd);
    const twap = recommendTwapSplits(points, orderSizeUsd, 25);
    const { rows: ladder, pacing } = buildExitLadder(
      points,
      orderSizeUsd,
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
    const savingsUsd = signedImpactDeltaUsd(orderSizeUsd, singleClipImpactBps, optimalTwapImpactBps);
    const netAllInCostBps =
      (optimalTwapImpactBps ?? 10_000) + (almgrenDrift90Usd / orderSizeUsd) * 10_000 * 0.5;
    const fillabilityTier = unavailableReason ? 'NOT_MEASURED' : classifyFillabilityTier(singleClipImpactBps);
    const status: ExecutionMatrixRow['status'] = unavailableReason ? 'UNAVAILABLE' :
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
      referencePriceUsd,
      unavailableReason,
      scheduleDurationHours: rowOpt?.scheduleDurationHours,
      clipAtQuotedTier: rowOpt?.hasLiveJupiterQuote,
      hourlyVolSource: pacing.hourlyVolSource,
      crossVenueBasisBps: item.crossVenueBasisBps,
      singleClipImpactBps,
      singleClipCostUsd,
      optimalSlices: optimalTwapImpactBps === null ? 1 : twap.optimalSlices,
      optimalClipSizeUsd: rowOpt?.clipSizeUsd ?? orderSizeUsd / Math.max(1, twap.optimalSlices),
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

  // A tolerance comparison is not transitive; round only for display.
  const last = 10_001;
  rawRows.sort((a, b) =>
    (a.singleClipImpactBps ?? last) - (b.singleClipImpactBps ?? last) ||
    (a.optimalTwapImpactBps ?? last) - (b.optimalTwapImpactBps ?? last) ||
    b.reserveUsd - a.reserveUsd || a.mint.localeCompare(b.mint) || a.poolAddress.localeCompare(b.poolAddress)
  );

  const rows: ExecutionMatrixRow[] = rawRows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  const routableRows = rows.filter(
    (r): r is ExecutionMatrixRow & { singleClipImpactBps: number } =>
      r.status !== 'UNROUTABLE' && r.singleClipImpactBps !== null
  );
  return {
    orderSizeUsd,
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
