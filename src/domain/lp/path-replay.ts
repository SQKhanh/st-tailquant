import { sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import { clmmEfficiencyMultiplier, evaluateClmmRatio } from './math';

export interface EmpiricalLpPathReplayResult {
  windowLabel: string;
  barCount: number;
  actualHours: number;
  inRangeBars: number;
  outOfRangeBars: number;
  actualTimeInRangePct: number;
  outOfRangeHours: number;
  rebalanceTriggerCount: number;
  empiricalFeeEarnedUsd: number;
  empiricalLvrBleedUsd: number;
  realizedIlUsd: number;
  rebalanceSlippageCostUsd: number;
  initialHodlValueUsd: number;
  finalClmmPrincipalUsd: number;
  netEmpiricalPnlUsd: number;
  netEmpiricalReturnPct: number;
  netEmpiricalAprPct: number;
  netVsInitialHodlUsd: number;
  terminalPriceRatio: number;
}

export interface RangeWidthFrontierRow {
  widthLabel: string;
  lowerRatio: number;
  upperRatio: number;
  clmmMultiplier: number;
  timeInRangePct: number;
  rebalanceTriggers: number;
  feeAprPct: number;
  lvrBleedAprPct: number;
  rebalanceCostAprPct: number;
  netFrontierAprPct: number;
  netEmpiricalReturnPct: number;
  isOptimal: boolean;
}

export interface RangeWidthFrontierReport {
  windowLabel: string;
  barCount: number;
  optimalWidthLabel: string;
  rows: RangeWidthFrontierRow[];
}

function activeEfficiencyForBand(
  lowerRatio: number,
  upperRatio: number,
  feeTierBps: number,
  reserveUsd: number,
  capitalUsd: number,
  isFullRange: boolean
): number {
  const share = reserveUsd > 0 ? reserveUsd / (reserveUsd + capitalUsd) : 1;
  if (isFullRange) return share;
  const rawConc = clmmEfficiencyMultiplier(lowerRatio, upperRatio);
  // Preserve distinct geometric concentration across ±2% (100.25x)..±20% (10.38x)
  // while bounding micro-band explosions safely by fee tier.
  const maxConcCap = feeTierBps <= 5 ? 110 : 60;
  const activeMult = Math.min(maxConcCap, rawConc);
  return activeMult * share;
}

/** Replay historical OHLCV path through a CLMM band to compute empirical fees, IL & rebalances. */
export function simulateEmpiricalLpPathReplay(params: {
  bars: OhlcvBar[];
  lowerRatio: number;
  upperRatio: number;
  capitalUsd: number;
  fullRangeFeeAprPct: number;
  feeTierBps: number;
  reserveUsd: number;
  horizonDays: number;
  isFullRange?: boolean;
}): EmpiricalLpPathReplayResult {
  const sorted = sortAndCleanOhlcv(params.bars);
  const safeCap = Math.max(100, params.capitalUsd);
  const sliced = params.horizonDays <= 7 && sorted.length > 168 ? sorted.slice(-168) : sorted;
  const windowLabel = sliced.length >= 240 ? `${Math.round(sliced.length / 24)}d Pair Path` : '7d Pair Path';

  if (sliced.length < 2 || !(sliced[0].close > 0)) {
    return {
      windowLabel,
      barCount: sliced.length,
      actualHours: 0,
      inRangeBars: 0,
      outOfRangeBars: 0,
      actualTimeInRangePct: 0,
      outOfRangeHours: 0,
      rebalanceTriggerCount: 0,
      empiricalFeeEarnedUsd: 0,
      empiricalLvrBleedUsd: 0,
      realizedIlUsd: 0,
      rebalanceSlippageCostUsd: 0,
      initialHodlValueUsd: safeCap,
      finalClmmPrincipalUsd: safeCap,
      netEmpiricalPnlUsd: 0,
      netEmpiricalReturnPct: 0,
      netEmpiricalAprPct: 0,
      netVsInitialHodlUsd: 0,
      terminalPriceRatio: 1,
    };
  }

  const p0 = sliced[0].close;
  const { lowerRatio, upperRatio } = params;
  let inRangeBars = 0;
  let outOfRangeBars = 0;
  let inRangeHours = 0;
  let outOfRangeHours = 0;
  let rebalanceTriggerCount = 0;
  let logVarSumInRange = 0;
  let prevInRange = lowerRatio < 1 && upperRatio > 1;

  for (let i = 1; i < sliced.length; i++) {
    const dtHours = Math.max(0.25, Math.min(24, (sliced[i].timestamp - sliced[i - 1].timestamp) / 3600));
    const prevRatio = sliced[i - 1].close / p0;
    const ratio = sliced[i].close / p0;
    const isInside = ratio > lowerRatio && ratio < upperRatio;
    if (isInside) {
      inRangeBars += 1;
      inRangeHours += dtHours;
      const lr = prevRatio > 0 && ratio > 0 ? Math.log(ratio / prevRatio) : 0;
      logVarSumInRange += lr * lr;
    } else {
      outOfRangeBars += 1;
      outOfRangeHours += dtHours;
    }
    if (i > 1 && isInside !== prevInRange) {
      rebalanceTriggerCount += 1;
    }
    prevInRange = isInside;
  }

  const totalBars = Math.max(1, inRangeBars + outOfRangeBars);
  const actualHours = inRangeHours + outOfRangeHours;
  const actualTimeInRangePct = (inRangeBars / totalBars) * 100;
  const mult = activeEfficiencyForBand(
    lowerRatio,
    upperRatio,
    params.feeTierBps,
    params.reserveUsd,
    safeCap,
    Boolean(params.isFullRange)
  );

  // Enforce strict OOR invariant: zero fees and zero LVR when position was never active in range
  const empiricalFeeEarnedUsd =
    inRangeHours > 0 ? safeCap * (Math.max(0, params.fullRangeFeeAprPct) / 100) * mult * (inRangeHours / 8760) : 0;
  const empiricalLvrBleedUsd =
    inRangeHours > 0 ? (mult * logVarSumInRange * safeCap) / 8 : 0;

  const swapNotional = safeCap * 0.5;
  const impactBps = params.reserveUsd > 0 ? Math.min(2_500, (swapNotional / params.reserveUsd) * 10_000) : 15;
  const rebalRate = (Math.max(0, params.feeTierBps) + impactBps) / 10_000;
  const rebalanceSlippageCostUsd = Math.min(safeCap, rebalanceTriggerCount * swapNotional * rebalRate);

  const terminalRatio = sliced[sliced.length - 1].close / p0;
  const clmmOutcome = evaluateClmmRatio(terminalRatio, lowerRatio, upperRatio);
  const scale = clmmOutcome.v0 > 0 ? safeCap / clmmOutcome.v0 : 0;
  const initialHodlValueUsd = clmmOutcome.vHodl * scale;
  const finalClmmPrincipalUsd = clmmOutcome.vLp * scale;
  const realizedIlUsd = finalClmmPrincipalUsd - initialHodlValueUsd;
  const netVsInitialHodlUsd = empiricalFeeEarnedUsd + realizedIlUsd - rebalanceSlippageCostUsd;
  const netCarryFlowUsd = empiricalFeeEarnedUsd - empiricalLvrBleedUsd - rebalanceSlippageCostUsd;
  const netEmpiricalReturnPct = (netVsInitialHodlUsd / safeCap) * 100;
  const annFactor = actualHours > 0 ? 8760 / actualHours : 0;

  return {
    windowLabel,
    barCount: sliced.length,
    actualHours,
    inRangeBars,
    outOfRangeBars,
    actualTimeInRangePct,
    outOfRangeHours,
    rebalanceTriggerCount,
    empiricalFeeEarnedUsd,
    empiricalLvrBleedUsd,
    realizedIlUsd,
    rebalanceSlippageCostUsd,
    initialHodlValueUsd,
    finalClmmPrincipalUsd,
    netEmpiricalPnlUsd: netVsInitialHodlUsd,
    netEmpiricalReturnPct,
    netEmpiricalAprPct: (netCarryFlowUsd / safeCap) * annFactor * 100,
    netVsInitialHodlUsd,
    terminalPriceRatio: terminalRatio,
  };
}

const FRONTIER_WIDTHS: ReadonlyArray<{
  label: string;
  lower: number;
  upper: number;
  isFullRange?: boolean;
}> = [
  { label: '±2%', lower: 0.98, upper: 1.02 },
  { label: '±5%', lower: 0.95, upper: 1.05 },
  { label: '±10%', lower: 0.9, upper: 1.1 },
  { label: '±20%', lower: 0.8, upper: 1.2 },
  { label: 'Full-Range', lower: 0.01, upper: 100, isFullRange: true },
];

/** Build Efficient Range-Width Frontier ranking ±2%..Full-Range by Net Fee − LVR − Rebalance APR. */
export function buildRangeWidthFrontier(params: {
  bars: OhlcvBar[];
  capitalUsd: number;
  fullRangeFeeAprPct: number;
  feeTierBps: number;
  reserveUsd: number;
  horizonDays: number;
}): RangeWidthFrontierReport {
  const safeCap = Math.max(100, params.capitalUsd);
  const rawRows = FRONTIER_WIDTHS.map((w) => {
    const replay = simulateEmpiricalLpPathReplay({
      bars: params.bars,
      lowerRatio: w.lower,
      upperRatio: w.upper,
      capitalUsd: safeCap,
      fullRangeFeeAprPct: params.fullRangeFeeAprPct,
      feeTierBps: params.feeTierBps,
      reserveUsd: params.reserveUsd,
      horizonDays: params.horizonDays,
      isFullRange: w.isFullRange,
    });
    const annFactor = replay.actualHours > 0 ? (8760 / replay.actualHours) * (100 / safeCap) : 0;
    const feeAprPct = replay.empiricalFeeEarnedUsd * annFactor;
    const lvrBleedAprPct = replay.empiricalLvrBleedUsd * annFactor;
    const rebalanceCostAprPct = replay.rebalanceSlippageCostUsd * annFactor;
    const netFrontierAprPct = feeAprPct - lvrBleedAprPct - rebalanceCostAprPct;
    const mult = activeEfficiencyForBand(
      w.lower,
      w.upper,
      params.feeTierBps,
      params.reserveUsd,
      safeCap,
      Boolean(w.isFullRange)
    );
    return {
      widthLabel: w.label,
      lowerRatio: w.lower,
      upperRatio: w.upper,
      clmmMultiplier: mult,
      timeInRangePct: replay.actualTimeInRangePct,
      rebalanceTriggers: replay.rebalanceTriggerCount,
      feeAprPct,
      lvrBleedAprPct,
      rebalanceCostAprPct,
      netFrontierAprPct,
      netEmpiricalReturnPct: replay.netEmpiricalReturnPct,
      isOptimal: false,
      _windowLabel: replay.windowLabel,
      _barCount: replay.barCount,
    };
  });

  let bestIdx = 0;
  for (let i = 1; i < rawRows.length; i++) {
    if (rawRows[i].netFrontierAprPct > rawRows[bestIdx].netFrontierAprPct) bestIdx = i;
  }

  return {
    windowLabel: rawRows[0]?._windowLabel || '7d Pair Path',
    barCount: rawRows[0]?._barCount || 0,
    optimalWidthLabel: rawRows[bestIdx]?.widthLabel || '±10%',
    rows: rawRows.map(({ _windowLabel: _w, _barCount: _b, ...row }, idx) => {
      void _w;
      void _b;
      return { ...row, isOptimal: idx === bestIdx };
    }),
  };
}
