import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OhlcvBar } from '@/domain/shared/types';

const mocks = vi.hoisted(() => ({
  getPoolOhlcv: vi.fn(),
  getTokenOhlcv: vi.fn(),
}));

vi.mock('@/adapters/coingecko', () => ({
  getPoolOhlcv: mocks.getPoolOhlcv,
  getTokenOhlcv: mocks.getTokenOhlcv,
}));

import { buildCorrelationMatrixData, runCorrelationService } from './correlation.service';
import { ServiceHttpError } from './telemetry';

function makeDailyBars(days: number, drift: number): OhlcvBar[] {
  return Array.from({ length: days }, (_, i) => {
    const px = 100 * Math.exp(drift * i + 0.02 * Math.sin(i * 0.7));
    return {
      timestamp: 1_795_000_000 + i * 86_400,
      open: px,
      high: px * 1.01,
      low: px * 0.99,
      close: px,
      volume: 500_000,
    };
  });
}

describe('Services: Correlation Matrix Lazy BFF & Guardrails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects out-of-range days query parameter cleanly with ServiceHttpError(400)', async () => {
    await expect(runCorrelationService({ days: 'abc' })).rejects.toBeInstanceOf(ServiceHttpError);
    await expect(runCorrelationService({ days: 5 })).rejects.toBeInstanceOf(ServiceHttpError);
  });

  it('degrades gracefully when partial RWA OHLCV feeds fail while keeping SOL & crypto pairs valid', async () => {
    mocks.getPoolOhlcv.mockResolvedValue({ data: makeDailyBars(30, 0.01), cached: false, stale: false, fetchedAt: Date.now() });
    mocks.getTokenOhlcv.mockRejectedValue(new Error('CoinGecko CG-LeakSecretKey123 rate limit'));

    const res = await buildCorrelationMatrixData(30);
    expect(res.matrix.symbols.length).toBeGreaterThanOrEqual(4);
    expect(res.skippedSymbols).toEqual(['TSLAx', 'GOOGLx']);
    expect(res.matrix.crashTailRows.length).toBeGreaterThanOrEqual(4);
  });
});
