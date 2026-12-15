import type {
  BasketDiagnostics,
  BasketOutlierAttribution,
  BasketPoolRun,
} from './types';

const SEVEN_DAYS_SEC = 7 * 86_400;
const SHORT_HISTORY_BARS = 30;
const TINY_PRICE_USD = 0.001;

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeAssetGap(runs: BasketPoolRun[]): number | null {
  if (runs.length === 0) return null;
  const survivors = runs.filter((r) => !r.isDistressed);
  if (survivors.length === 0 || survivors.length === runs.length) return null;
  const unbiased = mean(runs.map((r) => r.underlyingReturnPct));
  const survivorAvg = mean(survivors.map((r) => r.underlyingReturnPct));
  return survivorAvg - unbiased;
}

/**
 * Computes transparent cohort diagnostics without modifying or clipping
 * the unweighted arithmetic mean definition of Asset B&H Gap.
 */
export function computeBasketDiagnostics(
  runs: BasketPoolRun[],
  assetSurvivorshipGapPct: number
): BasketDiagnostics {
  const survivorRuns = runs.filter((r) => !r.isDistressed);
  const hasSurvivors = survivorRuns.length > 0;

  let topAssetOutlier: BasketOutlierAttribution | null = null;
  if (hasSurvivors && runs.length >= 2) {
    // Identify the member that widens the observed gap most in its reported direction.
    const gapSign = assetSurvivorshipGapPct >= 0 ? 1 : -1;
    let bestScore = -Infinity;
    for (let i = 0; i < runs.length; i += 1) {
      const candidate = runs[i];
      const remaining = runs.filter((_, idx) => idx !== i);
      const gapWithout = computeAssetGap(remaining);
      if (gapWithout === null) continue;
      const impact = assetSurvivorshipGapPct - gapWithout;
      const directionalScore = impact * gapSign;
      if (directionalScore > bestScore) {
        bestScore = directionalScore;
        topAssetOutlier = {
          poolName: candidate.poolName,
          poolAddress: candidate.poolAddress,
          cohortStatus: candidate.cohortStatus,
          underlyingReturnPct: candidate.underlyingReturnPct,
          gapWithoutOutlierPp: gapWithout,
          impactOnGapPp: impact,
        };
      }
    }
  }

  let latestTimestamp = 0;
  const spans: number[] = [];
  for (const r of runs) {
    if (r.result.endTimestamp > latestTimestamp) {
      latestTimestamp = r.result.endTimestamp;
    }
    const span = Math.max(0, r.result.endTimestamp - r.result.startTimestamp);
    if (span > 0) spans.push(span);
  }
  const medianSpan = median(spans);

  let misalignedPoolCount = 0;
  let shortHistoryPoolCount = 0;
  let tinyStartPricePoolCount = 0;

  for (const r of runs) {
    const span = Math.max(0, r.result.endTimestamp - r.result.startTimestamp);
    const endsEarly =
      latestTimestamp > 0 && latestTimestamp - r.result.endTimestamp > SEVEN_DAYS_SEC;
    const spanDiverges =
      medianSpan > 0 && Math.abs(span - medianSpan) / medianSpan > 0.3;
    if (endsEarly || spanDiverges) {
      misalignedPoolCount += 1;
    }
    if (r.result.barCount < SHORT_HISTORY_BARS) {
      shortHistoryPoolCount += 1;
    }
    const firstPrice = r.result.equityCurve[0]?.price;
    if (typeof firstPrice === 'number' && firstPrice > 0 && firstPrice < TINY_PRICE_USD) {
      tinyStartPricePoolCount += 1;
    }
  }

  return {
    hasSurvivors,
    assetGapUnit: 'pp',
    topAssetOutlier,
    windowAlignment: {
      latestTimestamp,
      misalignedPoolCount,
      shortHistoryPoolCount,
      tinyStartPricePoolCount,
    },
  };
}
