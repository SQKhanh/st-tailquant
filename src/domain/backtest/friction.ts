import type { OhlcvBar } from '../shared/types';

// Before slippage: (1 + return) × (1 − fee) = 1 + fee.
// Zero on the desk requests a per-pool rate, unknown until data arrives.
export function feeOnlyBreakEvenPct(feeBps: number): number | null {
  if (!Number.isInteger(feeBps) || feeBps < 1 || feeBps > 500) return null;
  return 200 * feeBps / (10_000 - feeBps);
}

export function computeDynamicSlippageBps(
  positionUsd: number,
  poolReserveUsd: number,
  stressMultiplier = 1
): number {
  const safeReserve = Math.max(poolReserveUsd, 500);
  const ratio = Math.max(0, positionUsd) / safeReserve;
  const mult = Math.max(0.5, stressMultiplier);
  // Base 2 bps spread + constant-product price impact ~ 10000 * (dx / reserve)
  return Math.min(2500, (2 + ratio * 10000) * mult);
}

// Mean loss over exactly 1% of the empirical probability mass. The final
// observation contributes n%100 hundredths; don't drop zero/positive returns.
export function sortedTailMetrics(sorted: readonly number[], n: number) {
  const full = Math.floor(n / 100);
  let mass = 0;
  for (let i = 0; i < full; i++) mass += 100 * sorted[i];
  mass += (n % 100) * sorted[full];
  return {
    var95Pct: Math.max(0, -100 * sorted[Math.floor(0.05 * n)]),
    cvar99Pct: Math.max(0, -100 * mass / n),
  };
}

/**
 * Historical per-bar Value at Risk (95%) and Expected Shortfall / CVaR (99%/tail avg).
 * Returned as positive loss percentages (e.g. 2.40 means 2.40% tail loss).
 */
export function computeTailRiskMetrics(barReturns: number[]): {
  var95Pct: number;
  cvar99Pct: number;
} {
  if (barReturns.length < 4) return { var95Pct: 0, cvar99Pct: 0 };
  return sortedTailMetrics([...barReturns].sort((a, b) => a - b), barReturns.length);
}

export function computeUnderlyingDrawdownPct(bars: OhlcvBar[]): number {
  if (bars.length === 0) return 0;
  let peak = bars[0].high;
  let maxDd = 0;
  for (const b of bars) {
    if (b.high > peak) peak = b.high;
    if (peak > 0) {
      const dd = ((peak - b.low) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }
  return maxDd;
}
