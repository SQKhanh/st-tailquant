import type { OhlcvBar } from './types';

export function sortAndCleanOhlcv(rawBars: OhlcvBar[]): OhlcvBar[] {
  const byTs = new Map<number, OhlcvBar>();
  for (const b of rawBars) {
    if (
      Number.isFinite(b.timestamp) &&
      Number.isFinite(b.close) &&
      b.close > 0 &&
      Number.isFinite(b.open) &&
      b.open > 0 &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low)
    ) {
      byTs.set(b.timestamp, {
        timestamp: b.timestamp,
        open: b.open,
        high: Math.max(b.high, b.open, b.close),
        low: Math.min(b.low, b.open, b.close),
        close: b.close,
        volume: Math.max(0, Number.isFinite(b.volume) ? b.volume : 0),
      });
    }
  }
  return Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
}

export function estimatePeriodsPerYear(bars: OhlcvBar[], fallbackSec = 3600): number {
  if (bars.length < 3) return (365 * 86400) / fallbackSec;
  const diffs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const dt = bars[i].timestamp - bars[i - 1].timestamp;
    if (dt > 0) diffs.push(dt);
  }
  if (diffs.length === 0) return (365 * 86400) / fallbackSec;
  diffs.sort((a, b) => a - b);
  const medianDt = diffs[Math.floor(diffs.length / 2)];
  return (365 * 86400) / Math.max(60, medianDt);
}
