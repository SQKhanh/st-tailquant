import type { CandlestickData, UTCTimestamp } from 'lightweight-charts';
import { sortAndCleanOhlcv } from '@/domain/shared/ohlcv';
import type { OhlcvBar } from '@/domain/shared/types';
import { normalizeUnixSec, type TvChartPalette } from './tvTheme';

export interface NormalizedCandle {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  iso: string;
}

export interface HoverCandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
  time: string;
}

export function buildNormalizedLpCandles(
  bars: OhlcvBar[] | undefined,
  horizonDays: number
): { candles: NormalizedCandle[]; minData: number; maxData: number } {
  const cleaned = sortAndCleanOhlcv(bars ?? []);
  const sliced = horizonDays <= 7 && cleaned.length > 168 ? cleaned.slice(-168) : cleaned;
  if (sliced.length < 2 || !(sliced[0].close > 0)) {
    return { candles: [], minData: 1, maxData: 1 };
  }
  const baseClose = sliced[0].close;
  let prev = -1;
  let minData = Infinity;
  let maxData = -Infinity;
  const candles: NormalizedCandle[] = [];

  for (const b of sliced) {
    const t = normalizeUnixSec(b.timestamp, prev);
    prev = t;
    const o = (b.open > 0 ? b.open : b.close) / baseClose;
    const c = b.close / baseClose;
    const rawH = (b.high > 0 ? b.high : b.close) / baseClose;
    const rawL = (b.low > 0 ? b.low : b.close) / baseClose;
    const hi = Math.max(o, c, rawH, rawL);
    const lo = Math.min(o, c, rawH, rawL);
    if (lo < minData) minData = lo;
    if (hi > maxData) maxData = hi;
    candles.push({
      time: t,
      open: o,
      high: hi,
      low: lo,
      close: c,
      iso: new Date((t as number) * 1000).toISOString(),
    });
  }
  return { candles, minData, maxData };
}

export function styleLpCandlesForBand(
  candles: NormalizedCandle[],
  lowerRatio: number,
  upperRatio: number,
  palette: TvChartPalette
): { data: CandlestickData<UTCTimestamp>[]; inRangePct: number } {
  let inCount = 0;
  const data: CandlestickData<UTCTimestamp>[] = [];
  for (const c of candles) {
    const inBand = c.close >= lowerRatio && c.close <= upperRatio;
    if (inBand) inCount += 1;
    const bodyColor = !inBand
      ? palette.oorBody
      : c.close >= c.open
        ? palette.pos
        : palette.neg;
    const wickColor = !inBand ? palette.muted : bodyColor;
    data.push({
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      color: bodyColor,
      borderColor: inBand ? bodyColor : palette.muted,
      wickColor,
    });
  }
  return {
    data,
    inRangePct: candles.length > 0 ? (inCount / candles.length) * 100 : 0,
  };
}
