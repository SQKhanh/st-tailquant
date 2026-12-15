import { computeDynamicSlippageBps } from './friction';

export interface SpotOpenTrade {
  entryIdx: number;
  entryTimestamp: number;
  entryPrice: number;
  sizeUsd: number;
  entryFeeUsd: number;
  entrySlipUsd: number;
}

/** Size an unleveraged spot position so notional + entry fee + entry slippage <= cash. */
export function buildCashBackedSpotTrade(params: {
  idx: number;
  timestamp: number;
  fillPrice: number;
  initialCapital: number;
  realizedNetPnl: number;
  isBuyAndHold: boolean;
  positionFrac: number;
  poolReserveUsd: number;
  feeRate: number;
  slippageMultiplier?: number;
}): SpotOpenTrade | null {
  const currentNetEquity = params.initialCapital + params.realizedNetPnl;
  if (!(currentNetEquity > 0.01)) return null;
  const rawCashTarget = params.isBuyAndHold
    ? currentNetEquity
    : Math.min(currentNetEquity * params.positionFrac, params.poolReserveUsd * 0.1);
  const cashToDeploy = Math.min(currentNetEquity, rawCashTarget);
  if (!(cashToDeploy > 0)) return null;
  const mult = params.slippageMultiplier ?? 1;
  let sizeUsd = cashToDeploy / Math.max(1, 1 + params.feeRate);
  for (let iter = 0; iter < 3; iter++) {
    const slipRate = computeDynamicSlippageBps(sizeUsd, params.poolReserveUsd, mult) / 10_000;
    sizeUsd = cashToDeploy / Math.max(1, 1 + params.feeRate + slipRate);
  }
  const entrySlipBps = computeDynamicSlippageBps(sizeUsd, params.poolReserveUsd, mult);
  const exactEntryRate = params.feeRate + entrySlipBps / 10_000;
  if (sizeUsd * (1 + exactEntryRate) > cashToDeploy) {
    sizeUsd = cashToDeploy / Math.max(1, 1 + exactEntryRate);
  }
  return {
    entryIdx: params.idx,
    entryTimestamp: params.timestamp,
    entryPrice: params.fillPrice,
    sizeUsd,
    entryFeeUsd: sizeUsd * params.feeRate,
    entrySlipUsd: sizeUsd * (entrySlipBps / 10_000),
  };
}

/** Compute capped exit fees + slippage so exit frictions never exceed proceeds. */
export function computeCappedExitCosts(
  exitNotional: number,
  poolReserveUsd: number,
  feeRate: number,
  slippageMultiplier = 1
): { exitFeeUsd: number; exitSlipUsd: number } {
  const exitSlipBps = computeDynamicSlippageBps(exitNotional, poolReserveUsd, slippageMultiplier);
  const rawExitFee = exitNotional * feeRate;
  const rawExitSlip = exitNotional * (exitSlipBps / 10_000);
  const rawExitTotal = rawExitFee + rawExitSlip;
  const exitScale = rawExitTotal > exitNotional && rawExitTotal > 0 ? exitNotional / rawExitTotal : 1;
  return {
    exitFeeUsd: rawExitFee * exitScale,
    exitSlipUsd: rawExitSlip * exitScale,
  };
}
