import type { OhlcvBar } from '../shared/types';
import type { HourlyVolSource, SlippageTierPoint } from './types';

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

/** Positive = lower impact when split; negative = more expensive.
 * Both legs must be measurable. These bps already include the loss-cap bound.
 */
export function signedImpactDeltaUsd(
  notionalUsd: number, singleBps: number | null, splitBps: number | null
): number | null {
  if (!Number.isFinite(notionalUsd) || notionalUsd <= 0 ||
      singleBps == null || !Number.isFinite(singleBps) || singleBps < 0 || singleBps > 10_000 ||
      splitBps == null || !Number.isFinite(splitBps) || splitBps < 0 || splitBps > 10_000) return null;
  return notionalUsd * ((singleBps - splitBps) / 10_000);
}

function isRoutablePoint(t: SlippageTierPoint): t is SlippageTierPoint & { slippageBps: number } {
  return !t.error && !t.unroutable && t.slippageBps !== null && Number.isFinite(t.slippageBps) && t.orderUsd > 0;
}

export function isClipUnroutable(tiers: SlippageTierPoint[], clipUsd: number): boolean {
  const exactFailed = tiers.find(
    (t) => t.orderUsd === clipUsd && (t.unroutable || t.error || t.slippageBps === null)
  );
  if (exactFailed) return true;
  const valid = tiers.filter(isRoutablePoint);
  if (valid.length === 0) return true;
  const maxRoutable = Math.max(...valid.map((v) => v.orderUsd));
  const hasFailedAboveMax = tiers.some(
    (t) => (t.unroutable || t.error || t.slippageBps === null) && t.orderUsd > maxRoutable
  );
  const hasSmallerOrEqualFail = tiers.some(
    (t) => (t.unroutable || t.error || t.slippageBps === null) && t.orderUsd <= clipUsd
  );
  return clipUsd > maxRoutable && (hasFailedAboveMax || hasSmallerOrEqualFail);
}

export function interpolateImpactBps(tiers: SlippageTierPoint[], clipUsd: number): number {
  const valid = tiers.filter(isRoutablePoint).sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) return 0;

  const exact = valid.find((t) => t.orderUsd === clipUsd);
  if (exact) return Math.min(10_000, Math.max(0, exact.slippageBps));

  if (clipUsd <= valid[0].orderUsd) return Math.min(10_000, Math.max(0, valid[0].slippageBps));
  const last = valid[valid.length - 1];
  if (clipUsd >= last.orderUsd) return Math.min(10_000, Math.max(0, last.slippageBps));

  for (let i = 1; i < valid.length; i++) {
    if (clipUsd <= valid[i].orderUsd) {
      const a = valid[i - 1];
      const b = valid[i];
      const frac = (clipUsd - a.orderUsd) / (b.orderUsd - a.orderUsd);
      return Math.min(10_000, Math.max(0, a.slippageBps + frac * (b.slippageBps - a.slippageBps)));
    }
  }
  return Math.min(10_000, Math.max(0, last.slippageBps));
}

export function findExactTier(
  tiers: SlippageTierPoint[],
  clipUsd: number
): (SlippageTierPoint & { slippageBps: number }) | undefined {
  return tiers.filter(isRoutablePoint).find((t) => t.orderUsd === clipUsd);
}

export function recommendTwapSplits(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000,
  targetBps = 25
): {
  optimalSlices: number;
  recommendedSliceUsd: number;
  recommendedSliceSlippageBps: number | null;
  exceedsTargetBps: boolean;
  estimatedSavedUsd: number | null;
  unroutable?: boolean;
} {
  const valid = tiers.filter(isRoutablePoint);
  const singleUnroutable = isClipUnroutable(tiers, targetOrderUsd);
  if (valid.length === 0) {
    return {
      optimalSlices: 1,
      recommendedSliceUsd: targetOrderUsd,
      recommendedSliceSlippageBps: null,
      exceedsTargetBps: true,
      estimatedSavedUsd: null,
      unroutable: true,
    };
  }

  const singleClipBps = singleUnroutable ? 10_000 : interpolateImpactBps(valid, targetOrderUsd);
  if (!singleUnroutable && singleClipBps <= targetBps) {
    return {
      optimalSlices: 1,
      recommendedSliceUsd: targetOrderUsd,
      recommendedSliceSlippageBps: singleClipBps,
      exceedsTargetBps: false,
      estimatedSavedUsd: 0,
      unroutable: false,
    };
  }

  const candidateClips = LADDER_CLIP_STEPS.filter((c) => c > 1);
  const routableCandidates = candidateClips.filter((c) => !isClipUnroutable(tiers, targetOrderUsd / c));
  if (routableCandidates.length === 0) {
    return {
      optimalSlices: 1,
      recommendedSliceUsd: targetOrderUsd,
      recommendedSliceSlippageBps: singleUnroutable ? null : singleClipBps,
      exceedsTargetBps: true,
      estimatedSavedUsd: singleUnroutable ? null : 0,
      unroutable: singleUnroutable,
    };
  }

  let chosenClips = routableCandidates[routableCandidates.length - 1];
  for (const clips of routableCandidates) {
    const clipBps = interpolateImpactBps(valid, targetOrderUsd / clips);
    if (clipBps <= targetBps) {
      chosenClips = clips;
      break;
    }
  }

  const sliceUsd = targetOrderUsd / chosenClips;
  const sliceBps = interpolateImpactBps(valid, sliceUsd);
  const estimatedSavedUsd = signedImpactDeltaUsd(targetOrderUsd, singleUnroutable ? null : singleClipBps, sliceBps);
  return {
    optimalSlices: chosenClips,
    recommendedSliceUsd: sliceUsd,
    recommendedSliceSlippageBps: sliceBps,
    exceedsTargetBps: sliceBps > targetBps,
    estimatedSavedUsd,
    unroutable: false,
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
  hourlyVolSource: HourlyVolSource;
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
  const hourlyVolSource = rawHourly > 0 ? 'hourly' : rawDaily > 0 ? 'daily' : 'assumed';
  return { hourlySigma, dailySigma, hourlyVolSource };
}
