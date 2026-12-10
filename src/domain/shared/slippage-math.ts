export function computeExecutionSlippageBps(
  effectiveQuotePrice: number,
  referenceSpotPrice: number
): number {
  if (!(referenceSpotPrice > 0) || !(effectiveQuotePrice > 0)) return 0;
  return ((referenceSpotPrice - effectiveQuotePrice) / referenceSpotPrice) * 10_000;
}

export function computeBuyValueLossBps(
  effectiveBuyPrice: number,
  referenceSpotPrice: number
): number {
  if (!(effectiveBuyPrice > 0) || !(referenceSpotPrice > 0)) return 0;
  return ((effectiveBuyPrice - referenceSpotPrice) / effectiveBuyPrice) * 10_000;
}

export function computeHiddenCostUsd(orderUsd: number, slippageBps: number): number {
  const cappedFrac = Math.min(1, Math.max(0, slippageBps / 10_000));
  return Math.max(0, orderUsd) * cappedFrac;
}
