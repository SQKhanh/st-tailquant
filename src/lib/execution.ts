import type { SlippageTierPoint, TradeFlowSummary, TradePrint } from './types';

/**
 * Execution shortfall in basis points relative to reference price.
 * Positive bps means unfavorable slippage/shortfall.
 */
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

/**
 * Shared monotone piecewise-linear interpolator over measured Jupiter size-impact tiers.
 * Used identically by BOTH Optimal TWAP and Exit Ladder so their numbers always agree 100%.
 */
export function interpolateImpactBps(tiers: SlippageTierPoint[], clipUsd: number): number {
  const valid = tiers
    .filter((t) => !t.error && t.orderUsd > 0)
    .sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) return 0;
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

/**
 * Recommend optimal TWAP child clips using ONLY real measured Jupiter size impact
 * (zero fabricated fallback bps!). Guarantees exact consistency with buildExitLadder.
 */
export function recommendTwapSplits(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000,
  targetBps = 25
): {
  optimalSlices: number;
  recommendedSliceUsd: number;
  estimatedSavedUsd: number;
} {
  const valid = tiers.filter((t) => !t.error && t.orderUsd > 0);
  if (valid.length === 0) {
    return { optimalSlices: 1, recommendedSliceUsd: targetOrderUsd, estimatedSavedUsd: 0 };
  }

  const singleClipBps = interpolateImpactBps(valid, targetOrderUsd);
  const singleCostUsd = computeHiddenCostUsd(targetOrderUsd, singleClipBps);
  if (singleClipBps <= targetBps) {
    return { optimalSlices: 1, recommendedSliceUsd: targetOrderUsd, estimatedSavedUsd: 0 };
  }

  const candidateClips = [2, 5, 10, 25];
  let chosenClips = 25;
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
  const estimatedSavedUsd = Math.max(0, singleCostUsd - twapCostUsd);

  return {
    optimalSlices: chosenClips,
    recommendedSliceUsd: sliceUsd,
    estimatedSavedUsd,
  };
}

export interface ExitLadderRow {
  label: string;
  clips: number;
  clipSizeUsd: number;
  estimatedSlippageBps: number;
  totalSlippageCostUsd: number;
  netProceedsUsd: number;
  savingsVsSingleClipUsd: number;
}

/**
 * Stairwell-style liquidation ladder comparing single market clip vs multi-clip TWAP splits
 * using the exact same live Jupiter size-impact interpolator as recommendTwapSplits.
 */
export function buildExitLadder(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000,
  extraClipCount?: number
): ExitLadderRow[] {
  const valid = tiers.filter((t) => !t.error && t.orderUsd > 0);
  if (valid.length === 0) return [];

  const singleClipBps = interpolateImpactBps(valid, targetOrderUsd);
  const singleCost = computeHiddenCostUsd(targetOrderUsd, singleClipBps);

  const clipOptions = Array.from(
    new Set([1, 5, 10, 25, ...(extraClipCount && extraClipCount > 1 ? [extraClipCount] : [])])
  ).sort((a, b) => a - b);

  return clipOptions.map((clips) => {
    const clipSizeUsd = targetOrderUsd / clips;
    const bps = interpolateImpactBps(valid, clipSizeUsd);
    const totalSlippageCostUsd = computeHiddenCostUsd(targetOrderUsd, bps);
    return {
      label:
        clips === 1
          ? '1 × Full Market Clip'
          : `${clips} × $${Math.round(clipSizeUsd).toLocaleString()} TWAP Ladder`,
      clips,
      clipSizeUsd,
      estimatedSlippageBps: bps,
      totalSlippageCostUsd,
      netProceedsUsd: Math.max(0, targetOrderUsd - totalSlippageCostUsd),
      savingsVsSingleClipUsd: Math.max(0, singleCost - totalSlippageCostUsd),
    };
  });
}

export function analyzeTradeFlow(prints: TradePrint[]): TradeFlowSummary {
  if (prints.length === 0) {
    return {
      totalTrades: 0,
      buyCount: 0,
      sellCount: 0,
      buyVolumeUsd: 0,
      sellVolumeUsd: 0,
      totalVolumeUsd: 0,
      orderFlowImbalance: 0,
      buyVwapUsd: 0,
      sellVwapUsd: 0,
      vwapSpreadBps: 0,
      medianTradeUsd: 0,
      p95TradeUsd: 0,
      whaleSharePct: 0,
      anomalousCount: 0,
      recentPrints: [],
    };
  }

  let buyCount = 0;
  let sellCount = 0;
  let buyVolumeUsd = 0;
  let sellVolumeUsd = 0;
  let buyPriceWeightSum = 0;
  let sellPriceWeightSum = 0;
  let whaleVolumeUsd = 0;
  let anomalousCount = 0;

  const sizes: number[] = [];

  for (const t of prints) {
    const vol = Math.max(0, t.volumeUsd);
    sizes.push(vol);
    if (vol >= 5000) whaleVolumeUsd += vol;
    if (t.isAnomalous) anomalousCount += 1;

    if (t.kind === 'buy') {
      buyCount += 1;
      buyVolumeUsd += vol;
      if (t.priceUsd > 0) buyPriceWeightSum += t.priceUsd * vol;
    } else {
      sellCount += 1;
      sellVolumeUsd += vol;
      if (t.priceUsd > 0) sellPriceWeightSum += t.priceUsd * vol;
    }
  }

  const totalVolumeUsd = buyVolumeUsd + sellVolumeUsd;
  const orderFlowImbalance =
    totalVolumeUsd > 0 ? (buyVolumeUsd - sellVolumeUsd) / totalVolumeUsd : 0;
  const buyVwapUsd = buyVolumeUsd > 0 ? buyPriceWeightSum / buyVolumeUsd : 0;
  const sellVwapUsd = sellVolumeUsd > 0 ? sellPriceWeightSum / sellVolumeUsd : 0;
  const midVwap =
    buyVwapUsd > 0 && sellVwapUsd > 0 ? (buyVwapUsd + sellVwapUsd) / 2 : buyVwapUsd || sellVwapUsd;
  const vwapSpreadBps =
    midVwap > 0 && buyVwapUsd > 0 && sellVwapUsd > 0
      ? ((buyVwapUsd - sellVwapUsd) / midVwap) * 10_000
      : 0;

  sizes.sort((a, b) => a - b);
  const medianTradeUsd = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const p95TradeUsd = sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.95))] ?? 0;
  const whaleSharePct = totalVolumeUsd > 0 ? (whaleVolumeUsd / totalVolumeUsd) * 100 : 0;

  return {
    totalTrades: prints.length,
    buyCount,
    sellCount,
    buyVolumeUsd,
    sellVolumeUsd,
    totalVolumeUsd,
    orderFlowImbalance,
    buyVwapUsd,
    sellVwapUsd,
    vwapSpreadBps,
    medianTradeUsd,
    p95TradeUsd,
    whaleSharePct,
    anomalousCount,
    recentPrints: prints.slice(0, 40),
  };
}
