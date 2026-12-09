import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pingSolanaRpc: vi.fn(),
  runBacktestService: vi.fn(),
  runLpService: vi.fn(),
  runExecutionService: vi.fn(),
  runExecutionMatrixService: vi.fn(),
  runWalletAuditService: vi.fn(),
}));

vi.mock('@/adapters/solana-rpc', () => ({
  pingSolanaRpc: mocks.pingSolanaRpc,
  getTokenMintAuthorities: vi.fn(),
  getBatchMintAuthorities: vi.fn(),
  fetchWalletRawHoldings: vi.fn(),
}));

vi.mock('./backtest.service', () => ({
  runBacktestService: mocks.runBacktestService,
}));

vi.mock('./lp.service', () => ({
  runLpService: mocks.runLpService,
}));

vi.mock('./execution.service', () => ({
  runExecutionService: mocks.runExecutionService,
}));

vi.mock('./matrix.service', () => ({
  runExecutionMatrixService: mocks.runExecutionMatrixService,
}));

vi.mock('./wallet-audit.service', () => ({
  runWalletAuditService: mocks.runWalletAuditService,
}));

import { resolvePublicActionOrigin } from './blink.service';
import { buildExecutiveBriefData, runExecutiveBriefService } from './brief.service';
import { buildTelemetryRecord, ServiceHttpError, TelemetryContext } from './telemetry';

describe('Services: Executive Brief BFF, Telemetry & Origin Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('scrubs API keys, URLs, and paths out of TelemetryContext error records', () => {
    const ctx = new TelemetryContext('/api/backtest');
    ctx.addUpstream('coingecko');
    ctx.addUpstream('jupiter');
    ctx.recordCacheState({ cached: true, stale: false });

    const rec = buildTelemetryRecord(
      ctx,
      502,
      42.6,
      'Upstream failed with CG-SecretToken12345 at C:\\secret\\env.local and https://user:pw@evil.host/path'
    );

    expect(rec.route).toBe('/api/backtest');
    expect(rec.status).toBe(502);
    expect(rec.durationMs).toBe(43);
    expect(rec.cacheHit).toBe(true);
    expect(rec.staleServed).toBe(false);
    expect(rec.upstreams).toEqual(['coingecko', 'jupiter']);
    expect(rec.error).toContain('[REDACTED_KEY]');
    expect(rec.error).toContain('[PATH]');
    expect(rec.error).not.toContain('CG-SecretToken12345');
    expect(rec.error).not.toContain('user:pw');
  });

  it('aggregates all brief sections concurrently and isolates partial upstream failures safely', async () => {
    mocks.pingSolanaRpc.mockResolvedValue({ ok: true, slot: 333444555 });
    mocks.runBacktestService.mockResolvedValue({ mode: 'basket', basket: { poolCount: 10 } });
    mocks.runLpService.mockRejectedValue(
      new Error('CoinGecko 429 using key CG-LeakTestKey987654')
    );
    mocks.runExecutionService.mockResolvedValue({ symbol: 'SOL', orderUsd: 25000 });
    mocks.runExecutionMatrixService.mockResolvedValue({ matrix: { bestSymbol: 'SOL', rows: [] } });
    mocks.runWalletAuditService.mockResolvedValue({ report: { totalValueUsd: 5000 } });

    const brief = await buildExecutiveBriefData({
      walletAddress: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
      orderUsd: 25000,
      capitalUsd: 10000,
    });

    expect(brief.solanaSlot).toBe(333444555);
    expect(brief.basket.ok).toBe(true);
    expect(brief.execution.ok).toBe(true);
    expect(brief.matrix.ok).toBe(true);
    expect(brief.wallet.ok).toBe(true);
    expect(brief.lp.ok).toBe(false);
    expect(brief.partialFailures).toEqual(['lp']);
    expect(brief.lp.error).toContain('[REDACTED_KEY]');
    expect(brief.lp.error).not.toContain('CG-LeakTestKey987654');
  });

  it('rejects malformed wallet addresses on brief requests with ServiceHttpError(400)', async () => {
    await expect(
      runExecutiveBriefService({ wallet: 'not_valid_base58!!' })
    ).rejects.toBeInstanceOf(ServiceHttpError);
  });

  it('resolves forwarded HTTPS production host cleanly without leaking localhost', () => {
    const req = {
      headers: new Headers({
        'x-forwarded-host': 'st-tailquant.vercel.app',
        'x-forwarded-proto': 'https',
        host: 'localhost:3002',
      }),
    };
    const origin = resolvePublicActionOrigin(req, 'http://localhost:3002/api/actions/quote/SOL');
    expect(origin).toBe('https://st-tailquant.vercel.app');
    expect(origin).not.toContain('localhost');
  });
});
