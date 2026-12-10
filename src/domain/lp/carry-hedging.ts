export interface BreakEvenVolatilityReport {
  breakEvenVolPct: number;
  realizedVolPct: number;
  volCarryBufferPct: number;
  isCarryPositive: boolean;
}

export interface DeltaHedgedCarryReport {
  effectiveRangeFeeAprPct: number;
  annualizedLvrPct: number;
  annualizedRebalanceDragPct: number;
  unhedgedCarryAprPct: number;
  shortHedgeRatio: number;
  hasDirectPerp?: boolean;
  perpVenue: string;
  perpAnnualFundingPct: number;
  fundingCarryAprPct: number;
  deltaHedgedCarryAprPct: number;
  hedgeNote: string;
}

export function computeBreakEvenVolatilityPct(params: {
  effectiveRangeFeeAprPct: number;
  clmmEfficiencyMultiplier: number;
  timeInRangeProbPct: number;
  realizedVolPct: number;
}): BreakEvenVolatilityReport {
  const feeAprFrac = Math.max(0, params.effectiveRangeFeeAprPct) / 100;
  const effTir = Math.max(
    1,
    Math.max(1, params.clmmEfficiencyMultiplier) * Math.max(0.05, params.timeInRangeProbPct / 100)
  );
  const sigmaStarPct = Math.sqrt((8 * feeAprFrac) / effTir) * 100;
  const realizedVolPct = Math.max(0, params.realizedVolPct);

  return {
    breakEvenVolPct: sigmaStarPct,
    realizedVolPct,
    volCarryBufferPct: sigmaStarPct - realizedVolPct,
    isCarryPositive: sigmaStarPct >= realizedVolPct,
  };
}

export function computeDeltaHedgedLpCarry(params: {
  effectiveRangeFeeAprPct: number;
  expectedLvrCostHorizonPct: number;
  rebalanceDragHorizonPct: number;
  horizonDays: number;
  perpAnnualFundingPct: number;
  perpVenue?: string;
  hasDirectPerp?: boolean;
  targetSymbol?: string;
  shortHedgeRatio?: number;
}): DeltaHedgedCarryReport {
  const scaleYear = 365 / Math.max(1, params.horizonDays);
  const annualizedLvrPct = Math.max(0, params.expectedLvrCostHorizonPct) * scaleYear;
  const annualizedRebalanceDragPct = Math.max(0, params.rebalanceDragHorizonPct) * scaleYear;
  const unhedgedCarryAprPct =
    params.effectiveRangeFeeAprPct - annualizedLvrPct - annualizedRebalanceDragPct;

  const direct = params.hasDirectPerp ?? true;
  if (!direct) {
    const sym = params.targetSymbol || 'token';
    const isXStock = sym.length >= 5 && /x$/i.test(sym);
    return {
      effectiveRangeFeeAprPct: params.effectiveRangeFeeAprPct,
      annualizedLvrPct,
      annualizedRebalanceDragPct,
      unhedgedCarryAprPct,
      shortHedgeRatio: 0,
      hasDirectPerp: false,
      perpVenue: isXStock
        ? 'No Native Solana xStock Perp — Spot/LP Exposure Only'
        : `No Direct ${sym} Perp`,
      perpAnnualFundingPct: 0,
      fundingCarryAprPct: 0,
      deltaHedgedCarryAprPct: unhedgedCarryAprPct,
      hedgeNote: isXStock
        ? 'No Native Solana xStock Perp — Spot/LP Exposure Only.'
        : `No direct perp for ${sym} — unhedged LP carry only (LVR bleed -${annualizedLvrPct.toFixed(1)}% ann).`,
    };
  }

  const hedgeRatio = Math.min(1, Math.max(0, params.shortHedgeRatio ?? 0.5));
  const fundingCarryAprPct = hedgeRatio * params.perpAnnualFundingPct;
  const deltaHedgedCarryAprPct = unhedgedCarryAprPct + fundingCarryAprPct;
  const perpVenue = params.perpVenue || 'Solana Perp Market';
  const hedgeNote =
    params.perpAnnualFundingPct >= 0
      ? `Positive funding (+${params.perpAnnualFundingPct.toFixed(1)}% ann on ${perpVenue}): longs pay 0.5× short hedger (+${fundingCarryAprPct.toFixed(2)}% carry boost).`
      : `Crowded-short funding (${params.perpAnnualFundingPct.toFixed(1)}% ann on ${perpVenue}): short perp hedge pays ${fundingCarryAprPct.toFixed(2)}% carry drag.`;

  return {
    effectiveRangeFeeAprPct: params.effectiveRangeFeeAprPct,
    annualizedLvrPct,
    annualizedRebalanceDragPct,
    unhedgedCarryAprPct,
    shortHedgeRatio: hedgeRatio,
    hasDirectPerp: true,
    perpVenue,
    perpAnnualFundingPct: params.perpAnnualFundingPct,
    fundingCarryAprPct,
    deltaHedgedCarryAprPct,
    hedgeNote,
  };
}

export function computeHedgedCarrySummary(params: {
  effectiveRangeFeeAprPct: number;
  clmmEfficiencyMultiplier: number;
  timeInRangeProbPct: number;
  expectedLvrCostPct: number;
  rebalanceDragPct: number;
  realizedVolPct: number;
  horizonDays: number;
  perpAnnualFundingPct: number;
  perpVenue: string;
  hasDirectPerp: boolean;
  targetSymbol: string;
  lowerRatio?: number;
  upperRatio?: number;
}): BreakEvenVolatilityReport & DeltaHedgedCarryReport {
  const isOutOfRangeAtSpot =
    params.lowerRatio !== undefined &&
    params.upperRatio !== undefined &&
    (params.lowerRatio >= 1 || params.upperRatio <= 1);
  const feeAprPct = isOutOfRangeAtSpot ? 0 : params.effectiveRangeFeeAprPct;

  const breakEven = computeBreakEvenVolatilityPct({
    effectiveRangeFeeAprPct: feeAprPct,
    clmmEfficiencyMultiplier: params.clmmEfficiencyMultiplier,
    timeInRangeProbPct: params.timeInRangeProbPct,
    realizedVolPct: params.realizedVolPct,
  });

  const carry = computeDeltaHedgedLpCarry({
    effectiveRangeFeeAprPct: feeAprPct,
    expectedLvrCostHorizonPct: isOutOfRangeAtSpot ? 0 : params.expectedLvrCostPct,
    rebalanceDragHorizonPct: isOutOfRangeAtSpot ? 0 : params.rebalanceDragPct,
    horizonDays: params.horizonDays,
    perpAnnualFundingPct: params.perpAnnualFundingPct,
    perpVenue: params.perpVenue,
    hasDirectPerp: params.hasDirectPerp,
    targetSymbol: params.targetSymbol,
    shortHedgeRatio: 0.5,
  });

  return { ...breakEven, ...carry };
}
