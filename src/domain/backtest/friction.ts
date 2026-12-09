import type { OhlcvBar } from '../shared/types';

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

/**
 * Historical per-bar Value at Risk (95%) and Expected Shortfall / CVaR (99%/tail avg).
 * Returned as positive loss percentages (e.g. 2.40 means 2.40% tail loss).
 */
export function computeTailRiskMetrics(barReturns: number[]): {
  var95Pct: number;
  cvar99Pct: number;
} {
  if (barReturns.length < 4) return { var95Pct: 0, cvar99Pct: 0 };
  const sorted = [...barReturns].sort((a, b) => a - b);
  const varIdx = Math.min(sorted.length - 1, Math.max(0, Math.floor(0.05 * sorted.length)));
  const varReturn = sorted[varIdx];
  const var95Pct = varReturn < 0 ? Math.abs(varReturn) * 100 : 0;

  const tailCount = Math.max(1, Math.floor(0.03 * sorted.length));
  const tailSlice = sorted.slice(0, tailCount);
  const avgTail = tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length;
  const cvar99Pct = avgTail < 0 ? Math.max(var95Pct, Math.abs(avgTail) * 100) : 0;

  return { var95Pct, cvar99Pct };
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
