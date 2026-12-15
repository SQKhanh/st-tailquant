import type { OhlcvBar } from '../shared/types';
import {
  computeHiddenCostUsd,
  computeRealizedHourlyVol,
  findExactTier,
  formatDurationHours,
  interpolateImpactBps,
  isClipUnroutable,
  LADDER_CLIP_STEPS,
  signedImpactDeltaUsd,
} from './pacing';
import type { ExecutionPacingSummary, ExitLadderRow, SlippageTierPoint } from './types';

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
  const valid = tiers.filter((t) => !t.error && !t.unroutable && t.slippageBps !== null && t.orderUsd > 0);
  const emptyPacing: ExecutionPacingSummary = {
    avgDailyVolumeUsd: marketContext?.poolVolume24hUsd ?? 0,
    avgHourlyVolumeUsd: (marketContext?.poolVolume24hUsd ?? 0) / 24,
    hourlyVolSource: 'assumed',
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
    .filter((b) => b.close > 0 && Number.isFinite(b.close) && Number.isFinite(b.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp)
    .filter((b, i, xs) => b.timestamp !== xs[i-1]?.timestamp && b.timestamp !== xs[i+1]?.timestamp);
  // A missing or ambiguous hour breaks the replay window; never compress time.
  const continuous: number[] = [0];
  for (let i = 1; i < barsHourly.length; i++) {
    continuous[i] = barsHourly[i].timestamp - barsHourly[i-1].timestamp === 3600 ? continuous[i-1] + 1 : 0;
  }
  const barsDaily = [...(marketContext?.barsDaily || [])]
    .filter((b) => b.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  const recentDaily = barsDaily.slice(-30);
  const dailyVolAvg = recentDaily.length > 0 ? recentDaily.reduce((acc, b) => acc + Math.max(0, b.volume), 0) / recentDaily.length : 0;
  const avgDailyVolumeUsd = Math.max(marketContext?.poolVolume24hUsd ?? 0, dailyVolAvg, 10_000);
  const recentHourly = barsHourly.slice(-168);
  const hourlyVolAvg = recentHourly.length > 0 ? recentHourly.reduce((acc, b) => acc + Math.max(0, b.volume), 0) / recentHourly.length : 0;
  const avgHourlyVolumeUsd = Math.max(avgDailyVolumeUsd / 24, hourlyVolAvg, 500);

  const { hourlySigma, dailySigma, hourlyVolSource } = computeRealizedHourlyVol(barsHourly, barsDaily);
  const participationPacing = ([5, 10, 20] as const).map((capPct) => {
    const rawHours = targetOrderUsd / ((capPct / 100) * avgHourlyVolumeUsd);
    return { capPct, durationHours: rawHours, durationLabel: formatDurationHours(rawHours) };
  });

  const replayMaxHours = Math.min(48, Math.max(6, Math.round(Math.max(4, participationPacing[1].durationHours))));
  const direction = marketContext?.direction ?? 'buy';
  const singleUnroutable = isClipUnroutable(tiers, targetOrderUsd);
  const singleClipBps = singleUnroutable ? null : interpolateImpactBps(valid, targetOrderUsd);
  const imp1Frac = (singleClipBps ?? 10_000) / 10_000;

  const clipOptions = Array.from(
    new Set([...LADDER_CLIP_STEPS, ...(extraClipCount && extraClipCount > 1 ? [extraClipCount] : [])])
  ).sort((a, b) => a - b);

  const rows: ExitLadderRow[] = clipOptions.map((clips) => {
    const clipSizeUsd = targetOrderUsd / clips;
    const clipUnroutable = isClipUnroutable(tiers, clipSizeUsd);
    const exactTier = clipUnroutable ? undefined : findExactTier(valid, clipSizeUsd);
    const bps = clipUnroutable
      ? null
      : exactTier
        ? Math.min(10_000, Math.max(0, exactTier.slippageBps))
        : interpolateImpactBps(valid, clipSizeUsd);
    const totalSlippageCostUsd = bps !== null ? computeHiddenCostUsd(targetOrderUsd, bps) : 0;
    const scheduleDurationHours =
      clips === 1 ? 0 : Math.max(1, Math.min(48, Math.round(replayMaxHours * Math.min(1, clips / 25))));

    const twapStdFrac = scheduleDurationHours > 0 ? hourlySigma * Math.sqrt(scheduleDurationHours / 3) : 0;
    const almgrenDrift90Bps = 1.64485 * twapStdFrac * 10_000;
    const almgrenDrift90Usd = targetOrderUsd * (almgrenDrift90Bps / 10_000);

    let historicalReplayWinRatePct: number | null = null;
    let historicalReplaySampleCount = 0;
    let historicalMedianAdvantageUsd: number | null = null;

    if (clips > 1 && bps !== null && singleClipBps !== null && barsHourly.length > scheduleDurationHours + 4) {
      const impKFrac = bps / 10_000;
      const advantages: number[] = [];
      const offsets = Array.from({ length: clips }, (_, k) =>
        Math.round((k * scheduleDurationHours) / Math.max(1, clips - 1))
      );
      const maxStart = barsHourly.length - 1 - scheduleDurationHours;
      for (let t = 0; t <= maxStart; t++) {
        if (continuous[t + scheduleDurationHours] < scheduleDurationHours) continue;
        const p0 = barsHourly[t].close;
        // Sell equal token quantities; buy equal USD amounts. Compare the
        // resulting cash or tokens at the initial price, not a markup proxy.
        let relativeOutput = 0;
        for (const off of offsets) {
          const price = barsHourly[t + off].close;
          relativeOutput += direction === 'sell' ? price / p0 : p0 / price;
        }
        const advantage = (1 - impKFrac) * (relativeOutput / clips) - (1 - imp1Frac);
        if (Number.isFinite(advantage)) {
          advantages.push(Math.abs(advantage) < 1e-12 ? 0 : advantage * targetOrderUsd);
        }
      }

      if (advantages.length > 0) {
        historicalReplaySampleCount = advantages.length;
        historicalReplayWinRatePct = (advantages.filter((a) => a > 0).length / advantages.length) * 100;
        const sorted = advantages.sort((a, b) => a - b);
        const middle = (sorted.length - 1) / 2;
        historicalMedianAdvantageUsd = (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
      }
    }

    const savingsVsSingleClipUsd = signedImpactDeltaUsd(targetOrderUsd, singleClipBps, bps);

    return {
      label: clips === 1 ? '1 × Full Market Clip' : `${clips} × $${Math.round(clipSizeUsd).toLocaleString()} TWAP Ladder`,
      clips,
      clipSizeUsd,
      unroutable: clipUnroutable,
      estimatedSlippageBps: bps,
      totalSlippageCostUsd,
      netProceedsUsd: clipUnroutable ? 0 : Math.max(0, targetOrderUsd - totalSlippageCostUsd),
      savingsVsSingleClipUsd,
      hasLiveJupiterQuote: Boolean(exactTier),
      routeLabels: exactTier?.routeLabels?.slice(0, 2) || [],
      scheduleDurationHours,
      almgrenDrift90Bps,
      almgrenDrift90Usd,
      bestCase90CostUsd: totalSlippageCostUsd - almgrenDrift90Usd,
      worstCase90CostUsd: totalSlippageCostUsd + almgrenDrift90Usd,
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
      hourlyVolSource,
      hourlyVolPct: hourlySigma * 100,
      dailyVolPct: dailySigma * 100,
      ohlcvHourBars: barsHourly.length,
      ohlcvDayBars: barsDaily.length,
      participationPacing,
    },
  };
}
