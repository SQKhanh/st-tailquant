import { sortAndCleanOhlcv } from '@/domain/shared/ohlcv';

// [] means an observed empty market. A missing list is a failed observation,
// not a short history. Pool and token candles must use the same rule.
function numeric(value: unknown) {
  return (typeof value === 'number' ||
    typeof value === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) &&
    Number.isFinite(Number(value));
}

export function decodeCandles(list?: number[][]) {
  if (!Array.isArray(list)) throw new Error('Missing CoinGecko candle series');
  if (list.some(row => !Array.isArray(row) || row.length < 5 ||
      row.slice(0, 6).some(n => !numeric(n)) ||
      Number(row[1]) <= 0 || Number(row[2]) <= 0 || Number(row[3]) < 0 ||
      Number(row[4]) <= 0 || Number(row[5]) < 0 ||
      !Number.isSafeInteger(Number(row[0])) || Number(row[0]) < 0 || Number(row[0]) > 8.64e12)) {
    throw new Error('Invalid CoinGecko candle series');
  }
  const bars = sortAndCleanOhlcv(list.map(row => ({
    timestamp: Number(row[0]), open: Number(row[1]), high: Number(row[2]),
    low: Number(row[3]), close: Number(row[4]), volume: Number(row[5] || 0),
  })));
  return bars;
}
