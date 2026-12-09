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
  perpVenue: string;
  perpAnnualFundingPct: number;
  fundingCarryAprPct: number;
  deltaHedgedCarryAprPct: number;
  hedgeNote: string;
}

/**
 * Milionis et al. (2022/2023) Break-Even Volatility sigma*:
 * Annualized LVR = (M * TIR * sigma^2) / 8 = EffectiveFeeAPR
 *   => sigma* = sqrt(8 * EffectiveFeeAPR / max(1, M * TIR))
 */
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

/**
 * Computes annualized Delta-Hedged LP Carry accounting for LVR, rebalance drag,
 * and signed 0.5x Short Perpetual Funding Carry:
 *   Hedged_Carry = Fee_APR - LVR_APR - Rebal_APR + 0.5 * AnnPerpFundingPct
 * Note: Positive perp funding (+f) pays shorts (subsidizes delta hedge);
 * negative crowded-short funding (-f) deducts funding from short hedger.
 */
export function computeDeltaHedgedLpCarry(params: {
  effectiveRangeFeeAprPct: number;
  expectedLvrCostHorizonPct: number;
  rebalanceDragHorizonPct: number;
  horizonDays: number;
  perpAnnualFundingPct: number;
  perpVenue?: string;
  shortHedgeRatio?: number;
}): DeltaHedgedCarryReport {
  const scaleYear = 365 / Math.max(1, params.horizonDays);
  const annualizedLvrPct = Math.max(0, params.expectedLvrCostHorizonPct) * scaleYear;
  const annualizedRebalanceDragPct = Math.max(0, params.rebalanceDragHorizonPct) * scaleYear;
  const unhedgedCarryAprPct =
    params.effectiveRangeFeeAprPct - annualizedLvrPct - annualizedRebalanceDragPct;

  const hedgeRatio = Math.min(1, Math.max(0, params.shortHedgeRatio ?? 0.5));
  const fundingCarryAprPct = hedgeRatio * params.perpAnnualFundingPct;
  const deltaHedgedCarryAprPct = unhedgedCarryAprPct + fundingCarryAprPct;

  const perpVenue = params.perpVenue || 'Solana Perp Benchmark';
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
    perpVenue,
    perpAnnualFundingPct: params.perpAnnualFundingPct,
    fundingCarryAprPct,
    deltaHedgedCarryAprPct,
    hedgeNote,
  };
}
