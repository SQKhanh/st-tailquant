import type { SlippageTierPoint, TradeFlowSummary, TradePrint } from './types';

/**
 * Execution shortfall in basis points relative to reference spot price.
 * Positive bps means trader receives less than spot reference (unfavorable slippage).
 */
export function computeExecutionSlippageBps(
  effectiveQuotePrice: number,
  referenceSpotPrice: number
): number {
  if (!(referenceSpotPrice > 0) || !(effectiveQuotePrice > 0)) return 0;
  return ((referenceSpotPrice - effectiveQuotePrice) / referenceSpotPrice) * 10_000;
}

export function computeHiddenCostUsd(orderUsd: number, slippageBps: number): number {
  return Math.max(0, orderUsd) * (slippageBps / 10_000);
}

/**
 * Recommend optimal TWAP child clips to keep per-slice slippage <= targetBps (default 25 bps).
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
  const valid = tiers
    .filter((t) => !t.error && t.orderUsd > 0)
    .sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) {
    return { optimalSlices: 1, recommendedSliceUsd: targetOrderUsd, estimatedSavedUsd: 0 };
  }

  const maxTier = valid[valid.length - 1];
  const currentCostUsd = Math.max(0, maxTier.hiddenCostUsd);
  if (maxTier.slippageBps <= targetBps) {
    return { optimalSlices: 1, recommendedSliceUsd: targetOrderUsd, estimatedSavedUsd: 0 };
  }

  // Find largest tier still within targetBps
  const safeTiers = valid.filter((t) => t.slippageBps <= targetBps);
  const safeSize =
    safeTiers.length > 0 ? safeTiers[safeTiers.length - 1].orderUsd : Math.max(250, targetOrderUsd / 10);
  const optimalSlices = Math.min(25, Math.max(2, Math.ceil(targetOrderUsd / safeSize)));
  const recommendedSliceUsd = targetOrderUsd / optimalSlices;

  // Estimate saved cost assuming slice slippage matches safe tier
  const safeBps = safeTiers.length > 0 ? Math.max(0, safeTiers[safeTiers.length - 1].slippageBps) : targetBps * 0.6;
  const twapCostUsd = targetOrderUsd * (safeBps / 10_000);
  const estimatedSavedUsd = Math.max(0, currentCostUsd - twapCostUsd);

  return { optimalSlices, recommendedSliceUsd, estimatedSavedUsd };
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
 * using live measured Jupiter slippage curve tiers.
 */
export function buildExitLadder(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000
): ExitLadderRow[] {
  const valid = tiers
    .filter((t) => !t.error && t.orderUsd > 0)
    .sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) return [];

  const interpolateBps = (clipUsd: number): number => {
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
  };

  const singleClipBps = interpolateBps(targetOrderUsd);
  const singleCost = targetOrderUsd * (singleClipBps / 10_000);

  return [1, 5, 25].map((clips) => {
    const clipSizeUsd = targetOrderUsd / clips;
    const bps = interpolateBps(clipSizeUsd);
    const totalSlippageCostUsd = targetOrderUsd * (bps / 10_000);
    return {
      label: clips === 1 ? '1 × Full Market Clip' : `${clips} × ${Math.round(clipSizeUsd).toLocaleString()} TWAP Ladder`,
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
