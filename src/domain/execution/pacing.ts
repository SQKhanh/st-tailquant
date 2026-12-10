import type { OhlcvBar } from '../shared/types';
import type { SlippageTierPoint } from './types';

export const LADDER_CLIP_STEPS = [1, 4, 10, 25] as const;

export function computeExecutionSlippageBps(
  effectiveQuotePrice: number,
  referenceSpotPrice: number
): number {
  if (!(referenceSpotPrice > 0) || !(effectiveQuotePrice > 0)) return 0;
  return ((referenceSpotPrice - effectiveQuotePrice) / referenceSpotPrice) * 10_000;
}

export function computeHiddenCostUsd(orderUsd: number, slippageBps: number): number {
  return Math.max(0, orderUsd) * (Math.max(0, slippageBps) / 10_000);
}

function isRoutablePoint(t: SlippageTierPoint): t is SlippageTierPoint & { slippageBps: number } {
  return !t.error && !t.unroutable && t.slippageBps !== null && Number.isFinite(t.slippageBps) && t.orderUsd > 0;
}

export function interpolateImpactBps(tiers: SlippageTierPoint[], clipUsd: number): number {
  const valid = tiers.filter(isRoutablePoint).sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) return 0;

  const exact = valid.find((t) => Math.abs(t.orderUsd - clipUsd) <= 1);
  if (exact) return Math.max(0, exact.slippageBps);

  if (clipUsd <= valid[0].orderUsd) return Math.max(0, valid[0].slippageBps);
  const last = valid[valid.length - 1];
  if (clipUsd >= last.orderUsd) return Math.max(0, last.slippageBps);

  for (let i = 1; i < valid.length; i++) {
    if (clipUsd <= valid[i].orderUsd) {
      const a = valid[i - 1];
      const b = valid[i];
      const frac = (clipUsd - a.orderUsd) / Math.max(1, b.orderUsd - a.orderUsd);
      return Math.max(0, a.slippageBps + frac * (b.slippageBps - a.slippageBps));
    }
  }
  return Math.max(0, last.slippageBps);
}

export function findExactTier(
  tiers: SlippageTierPoint[],
  clipUsd: number
): (SlippageTierPoint & { slippageBps: number }) | undefined {
  return tiers.filter(isRoutablePoint).find((t) => Math.abs(t.orderUsd - clipUsd) <= 1);
}

export function recommendTwapSplits(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000,
  targetBps = 25
): {
  optimalSlices: number;
  recommendedSliceUsd: number;
  recommendedSliceSlippageBps: number;
  exceedsTargetBps: boolean;
  estimatedSavedUsd: number;
} {
  const valid = tiers.filter(isRoutablePoint);
  if (valid.length === 0) {
    return {
      optimalSlices: 1,
      recommendedSliceUsd: targetOrderUsd,
      recommendedSliceSlippageBps: 0,
      exceedsTargetBps: false,
      estimatedSavedUsd: 0,
    };
  }

  const singleClipBps = interpolateImpactBps(valid, targetOrderUsd);
  const singleCostUsd = computeHiddenCostUsd(targetOrderUsd, singleClipBps);
  if (singleClipBps <= targetBps) {
    return {
      optimalSlices: 1,
      recommendedSliceUsd: targetOrderUsd,
      recommendedSliceSlippageBps: singleClipBps,
      exceedsTargetBps: false,
      estimatedSavedUsd: 0,
    };
  }

  const candidateClips = LADDER_CLIP_STEPS.filter((c) => c > 1);
  let chosenClips = candidateClips[candidateClips.length - 1];
  for (const clips of candidateClips) {
    const clipBps = interpolateImpactBps(valid, targetOrderUsd / clips);
    if (clipBps <= targetBps) {
      chosenClips = clips;
      break;
    }
  }

  const sliceUsd = targetOrderUsd / chosenClips;
  const sliceBps = interpolateImpactBps(valid, sliceUsd);
  const twapCostUsd = computeHiddenCostUsd(targetOrderUsd, sliceBps);
  return {
    optimalSlices: chosenClips,
    recommendedSliceUsd: sliceUsd,
    recommendedSliceSlippageBps: sliceBps,
    exceedsTargetBps: sliceBps > targetBps,
    estimatedSavedUsd: Math.max(0, singleCostUsd - twapCostUsd),
  };
}

export function formatDurationHours(hours: number): string {
  if (!(hours > 0)) return '0m (Instant)';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function computeRealizedHourlyVol(
  barsHourly: OhlcvBar[],
  barsDaily: OhlcvBar[]
): {
  hourlySigma: number;
  dailySigma: number;
} {
  const calcLogStd = (bars: OhlcvBar[]) => {
    const sorted = [...bars].filter((b) => b.close > 0).sort((a, b) => a.timestamp - b.timestamp);
    if (sorted.length < 4) return 0;
    const rets: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      rets.push(Math.log(sorted[i].close / sorted[i - 1].close));
    }
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const varSum = rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
    return Math.sqrt(varSum);
  };

  const rawHourly = calcLogStd(barsHourly);
  const rawDaily = calcLogStd(barsDaily);
  const hourlySigma = rawHourly > 0 ? rawHourly : rawDaily > 0 ? rawDaily / Math.sqrt(24) : 0.012;
  const dailySigma = rawDaily > 0 ? rawDaily : hourlySigma * Math.sqrt(24);
  return { hourlySigma, dailySigma };
}
