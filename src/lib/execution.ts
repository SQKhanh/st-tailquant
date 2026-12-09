import type { OhlcvBar, SlippageTierPoint, TradeFlowSummary, TradePrint } from './types';

export const LADDER_CLIP_STEPS = [1, 4, 10, 25] as const;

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
 * Used identically by BOTH Optimal TWAP and Exit Ladder when an exact per-step quote is absent.
 */
export function interpolateImpactBps(tiers: SlippageTierPoint[], clipUsd: number): number {
  const valid = tiers
    .filter((t) => !t.error && t.orderUsd > 0)
    .sort((a, b) => a.orderUsd - b.orderUsd);
  if (valid.length === 0) return 0;

  // Prefer exact per-step Jupiter quote when measured within $1 tolerance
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

function findExactTier(tiers: SlippageTierPoint[], clipUsd: number): SlippageTierPoint | undefined {
  return tiers.find((t) => !t.error && t.orderUsd > 0 && Math.abs(t.orderUsd - clipUsd) <= 1);
}

/**
 * Recommend optimal TWAP child clips using ONLY real measured Jupiter size impact
 * (zero fabricated fallback bps!). Candidate steps [4, 10, 25] match Exit Ladder steps 1:1.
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
  const estimatedSavedUsd = Math.max(0, singleCostUsd - twapCostUsd);

  return {
    optimalSlices: chosenClips,
    recommendedSliceUsd: sliceUsd,
    estimatedSavedUsd,
  };
}

export interface ExecutionPacingSummary {
  avgDailyVolumeUsd: number;
  avgHourlyVolumeUsd: number;
  hourlyVolPct: number;
  dailyVolPct: number;
  ohlcvHourBars: number;
  ohlcvDayBars: number;
  participationPacing: Array<{
    capPct: 5 | 10 | 20;
    durationHours: number;
    durationLabel: string;
  }>;
}

export interface ExitLadderRow {
  label: string;
  clips: number;
  clipSizeUsd: number;
  estimatedSlippageBps: number;
  totalSlippageCostUsd: number;
  netProceedsUsd: number;
  savingsVsSingleClipUsd: number;
  hasLiveJupiterQuote: boolean;
  routeLabels: string[];
  scheduleDurationHours: number;
  almgrenDrift90Bps: number;
  almgrenDrift90Usd: number;
  bestCase90CostUsd: number;
  worstCase90CostUsd: number;
  historicalReplayWinRatePct: number | null;
  historicalReplaySampleCount: number;
  historicalMedianAdvantageUsd: number;
}

export function formatDurationHours(hours: number): string {
  if (!(hours > 0)) return '0m (Instant)';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function computeRealizedHourlyVol(barsHourly: OhlcvBar[], barsDaily: OhlcvBar[]): {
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

/**
 * Stairwell + Almgren-Chriss Exit Ladder Simulator:
 * Compares 1-clip immediate fill against 4/10/25-clip TWAP splits using exact per-step
 * live Jupiter quotes plus volume-paced duration, 90% Drift Cone, and historical hourly replay.
 */
export function buildExitLadder(
  tiers: SlippageTierPoint[],
  targetOrderUsd = 25_000,
  extraClipCount?: number,
  marketContext?: {
    barsHourly?: OhlcvBar[];
    barsDaily?: OhlcvBar[];
    poolVolume24hUsd?: number;
    direction?: 'buy' | 'sell';
  }
): { rows: ExitLadderRow[]; pacing: ExecutionPacingSummary } {
  const valid = tiers.filter((t) => !t.error && t.orderUsd > 0);
  const emptyPacing: ExecutionPacingSummary = {
    avgDailyVolumeUsd: marketContext?.poolVolume24hUsd ?? 0,
    avgHourlyVolumeUsd: (marketContext?.poolVolume24hUsd ?? 0) / 24,
    hourlyVolPct: 1.2,
    dailyVolPct: 5.9,
    ohlcvHourBars: marketContext?.barsHourly?.length ?? 0,
    ohlcvDayBars: marketContext?.barsDaily?.length ?? 0,
    participationPacing: [
      { capPct: 5, durationHours: 0, durationLabel: '—' },
      { capPct: 10, durationHours: 0, durationLabel: '—' },
      { capPct: 20, durationHours: 0, durationLabel: '—' },
    ],
  };

  if (valid.length === 0) return { rows: [], pacing: emptyPacing };

  const barsHourly = [...(marketContext?.barsHourly || [])]
    .filter((b) => b.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);
  const barsDaily = [...(marketContext?.barsDaily || [])]
    .filter((b) => b.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  const recentDaily = barsDaily.slice(-30);
  const dailyVolAvg =
    recentDaily.length > 0
      ? recentDaily.reduce((acc, b) => acc + Math.max(0, b.volume), 0) / recentDaily.length
      : 0;
  const avgDailyVolumeUsd = Math.max(marketContext?.poolVolume24hUsd ?? 0, dailyVolAvg, 10_000);
  const recentHourly = barsHourly.slice(-168);
  const hourlyVolAvg =
    recentHourly.length > 0
      ? recentHourly.reduce((acc, b) => acc + Math.max(0, b.volume), 0) / recentHourly.length
      : 0;
  const avgHourlyVolumeUsd = Math.max(avgDailyVolumeUsd / 24, hourlyVolAvg, 500);

  const { hourlySigma, dailySigma } = computeRealizedHourlyVol(barsHourly, barsDaily);

  const participationPacing = ([5, 10, 20] as const).map((capPct) => {
    const rawHours = targetOrderUsd / ((capPct / 100) * avgHourlyVolumeUsd);
    const boundedHours = Math.min(720, rawHours);
    return {
      capPct,
      durationHours: boundedHours,
      durationLabel: formatDurationHours(boundedHours),
    };
  });

  const basePace10 = participationPacing[1].durationHours;
  const replayMaxHours = Math.min(48, Math.max(6, Math.round(Math.max(4, basePace10))));
  const direction = marketContext?.direction ?? 'buy';

  const singleClipBps = interpolateImpactBps(valid, targetOrderUsd);
  const singleCost = computeHiddenCostUsd(targetOrderUsd, singleClipBps);
  const imp1Frac = singleClipBps / 10_000;

  const clipOptions = Array.from(
    new Set([
      ...LADDER_CLIP_STEPS,
      ...(extraClipCount && extraClipCount > 1 ? [extraClipCount] : []),
    ])
  ).sort((a, b) => a - b);

  const rows: ExitLadderRow[] = clipOptions.map((clips) => {
    const clipSizeUsd = targetOrderUsd / clips;
    const exactTier = findExactTier(valid, clipSizeUsd);
    const bps = exactTier ? Math.max(0, exactTier.slippageBps) : interpolateImpactBps(valid, clipSizeUsd);
    const totalSlippageCostUsd = computeHiddenCostUsd(targetOrderUsd, bps);

    const scheduleDurationHours =
      clips === 1
        ? 0
        : Math.max(1, Math.min(48, Math.round(replayMaxHours * Math.min(1, clips / 25))));

    // Exact Almgren-Chriss linear TWAP variance: Var = sigma_hr^2 * (tau / 3); z_0.95 = 1.64485
    const twapStdFrac = scheduleDurationHours > 0 ? hourlySigma * Math.sqrt(scheduleDurationHours / 3) : 0;
    const almgrenDrift90Bps = 1.64485 * twapStdFrac * 10_000;
    const almgrenDrift90Usd = targetOrderUsd * (almgrenDrift90Bps / 10_000);
    const bestCase90CostUsd = totalSlippageCostUsd - almgrenDrift90Usd;
    const worstCase90CostUsd = totalSlippageCostUsd + almgrenDrift90Usd;

    // Historical hourly CoinGecko OHLCV replay across real trailing bars
    let historicalReplayWinRatePct: number | null = null;
    let historicalReplaySampleCount = 0;
    let historicalMedianAdvantageUsd = 0;

    if (clips > 1 && barsHourly.length > scheduleDurationHours + 4) {
      const impKFrac = bps / 10_000;
      const advantages: number[] = [];
      const offsets: number[] = [];
      for (let k = 0; k < clips; k++) {
        offsets.push(Math.round((k * scheduleDurationHours) / Math.max(1, clips - 1)));
      }
      const maxStart = barsHourly.length - 1 - scheduleDurationHours;
      for (let t = 0; t <= maxStart; t++) {
        const p0 = barsHourly[t].close;
        if (!(p0 > 0)) continue;
        let sumP = 0;
        for (const off of offsets) {
          sumP += barsHourly[t + off].close;
        }
        const pTwap = sumP / offsets.length;
        const advFrac =
          direction === 'sell'
            ? (pTwap * (1 - impKFrac) - p0 * (1 - imp1Frac)) / p0
            : (p0 * (1 + imp1Frac) - pTwap * (1 + impKFrac)) / p0;
        advantages.push(advFrac * targetOrderUsd);
      }

      if (advantages.length > 0) {
        historicalReplaySampleCount = advantages.length;
        const wins = advantages.filter((a) => a > 0).length;
        historicalReplayWinRatePct = (wins / advantages.length) * 100;
        const sorted = [...advantages].sort((a, b) => a - b);
        historicalMedianAdvantageUsd = sorted[Math.floor(sorted.length / 2)] ?? 0;
      }
    }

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
      hasLiveJupiterQuote: Boolean(exactTier),
      routeLabels: exactTier?.routeLabels?.slice(0, 2) || [],
      scheduleDurationHours,
      almgrenDrift90Bps,
      almgrenDrift90Usd,
      bestCase90CostUsd,
      worstCase90CostUsd,
      historicalReplayWinRatePct,
      historicalReplaySampleCount,
      historicalMedianAdvantageUsd,
    };
  });

  return {
    rows,
    pacing: {
      avgDailyVolumeUsd,
      avgHourlyVolumeUsd,
      hourlyVolPct: hourlySigma * 100,
      dailyVolPct: dailySigma * 100,
      ohlcvHourBars: barsHourly.length,
      ohlcvDayBars: barsDaily.length,
      participationPacing,
    },
  };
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
