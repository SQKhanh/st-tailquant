import type { TokenizedStockRow } from './types';

/**
 * Computes Executable Net Arbitrage Spread for Solana Tokenized Equities (xStocks / Ondo):
 *   Net_Arb_bps = max(0, |Gross_Premium_bps| - RoundTrip_Swap_And_Pool_Fee_bps)
 * Accounts for observed DEX round-trip slippage (default 18 bps if no Jupiter quote)
 * + Solana priority/TX costs (~2 bps), avoiding illusory weekend spread alerts.
 */
export function computeExecutableRwaArbSpread(
  grossPremiumBps: number | undefined,
  estimatedRoundTripSwapBps = 18,
  roundTripPriorityBps = 2
): {
  estimatedRoundTripCostBps: number;
  netArbSpreadBps: number;
  isExecutableArb: boolean;
} {
  const cost = Math.max(0, estimatedRoundTripSwapBps) + Math.max(0, roundTripPriorityBps);
  if (grossPremiumBps === undefined || !Number.isFinite(grossPremiumBps)) {
    return {
      estimatedRoundTripCostBps: cost,
      netArbSpreadBps: 0,
      isExecutableArb: false,
    };
  }
  const net = Math.max(0, Math.abs(grossPremiumBps) - cost);
  return {
    estimatedRoundTripCostBps: cost,
    netArbSpreadBps: net,
    isExecutableArb: net > 5,
  };
}

export function enrichTokenizedStocksWithNetArb(
  rows: TokenizedStockRow[],
  roundTripCostByMint: Record<string, number> = {}
): TokenizedStockRow[] {
  return rows.map((row) => {
    if (row.premiumBps === undefined) return row;
    const reserveBasedSwapBps =
      row.solanaPoolReserveUsd && row.solanaPoolReserveUsd > 0
        ? Math.min(450, 12 + Math.round((10_000 * 2_000) / Math.max(25_000, row.solanaPoolReserveUsd)))
        : 28;
    const estRoundTrip =
      row.solanaMint && roundTripCostByMint[row.solanaMint] !== undefined
        ? roundTripCostByMint[row.solanaMint]
        : reserveBasedSwapBps;
    const arb = computeExecutableRwaArbSpread(row.premiumBps, estRoundTrip);
    return {
      ...row,
      estimatedRoundTripCostBps: arb.estimatedRoundTripCostBps,
      netArbSpreadBps: arb.netArbSpreadBps,
      isExecutableArb: arb.isExecutableArb,
    };
  });
}
