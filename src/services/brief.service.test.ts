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
    mocks.runWalletAuditService.mockResolvedValue({ coverage: { status: 'complete' }, report: { totalValueUsd: 5000 } });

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

  it('keeps markets-only and full briefs isolated without fetching an unused basket', async () => {
    mocks.pingSolanaRpc.mockResolvedValue({ slot: 123 });
    mocks.runBacktestService.mockResolvedValue({ mode: 'basket', basket: { poolCount: 7 } });
    mocks.runLpService.mockResolvedValue({});
    mocks.runExecutionService.mockResolvedValue({});
    mocks.runExecutionMatrixService.mockResolvedValue({ matrix: { rows: [] } });
    mocks.runWalletAuditService.mockImplementation(async () => ({
      coverage: { status: 'empty' }, report: { isEmptyWallet: true }, fetchedAt: Date.now(),
    }));
    const lean = await runExecutiveBriefService({ omitBasket: true });
    expect(mocks.runBacktestService).not.toHaveBeenCalled();
    expect(lean.basket).toEqual({ ok: false, omitted: true });
    expect(lean.partialFailures).toEqual([]);
    const full = await runExecutiveBriefService({});
    expect(mocks.runBacktestService).toHaveBeenCalledTimes(1);
    expect(full.basket.data?.basket.poolCount).toBe(7);
    const repeated = await runExecutiveBriefService({ omitBasket: true });
    expect(repeated.basket).toEqual(lean.basket);
    expect(mocks.runExecutionMatrixService).toHaveBeenCalledTimes(2);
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

describe('Brief RPC provenance', () => {
  const yes = { ok: true, slot: 333_444_555 };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.runBacktestService.mockResolvedValue({ mode: 'basket', basket: { poolCount: 7 } });
    mocks.runLpService.mockResolvedValue({});
    mocks.runExecutionService.mockResolvedValue({});
    mocks.runExecutionMatrixService.mockResolvedValue({ matrix: { rows: [] } });
    mocks.runWalletAuditService.mockImplementation(async () => ({
      coverage: { status: 'empty' }, report: { isEmptyWallet: true }, fetchedAt: Date.now(),
    }));
  });

  it('keeps the RPC receipt separate from later market settlement, and preserves it on a cache hit', async () => {
    const start = 1_700_000_000_000;
    vi.useFakeTimers({ now: start });
    try {
      for (const omitBasket of [false, true]) {
        for (const delay of [0, 1, 2300, 8800]) {
          const requested = Date.now();
          mocks.pingSolanaRpc.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(yes), 7)));
          mocks.runLpService.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve({}), 7 + delay)));
          const params = { omitBasket, capitalUsd: 2345 + delay };
          const inflight = runExecutiveBriefService(params);
          await vi.advanceTimersByTimeAsync(7 + delay);
          const first = await inflight;
          expect(first.solanaSlot).toBe(yes.slot);
          expect(Date.parse(first.solanaSlotObservedAtIso!)).toBe(requested + 7);
          expect(Date.parse(first.generatedAtIso)).toBe(requested + 7 + delay);
          await vi.advanceTimersByTimeAsync(29_999);
          const cached = await runExecutiveBriefService(params);
          expect(cached).toEqual({ ...first, cached: true });
        }
      }
      expect(mocks.pingSolanaRpc).toHaveBeenCalledTimes(8);
      expect(mocks.runLpService).toHaveBeenCalledTimes(8);
      expect(mocks.runBacktestService).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not disable independent section caching or leak an unconfirmed slot after a failed ping', async () => {
    let attempts = 0;
    for (const omitBasket of [false, true]) {
      for (const bad of [
        undefined, null, { ok: true }, { slot: 1 }, { ok: false, slot: 1 }, { ok: 1, slot: 1 },
        ...[-1, 0, 0.01, 42.5, '456', 2 ** 53, Infinity, NaN].map(slot => ({ ok: true, slot })),
      ]) {
        if (bad === undefined) mocks.pingSolanaRpc.mockRejectedValueOnce(new Error('no RPC'));
        else mocks.pingSolanaRpc.mockResolvedValueOnce(bad);
        const params = { omitBasket, capitalUsd: 321_000 + attempts++ };
        const first = await runExecutiveBriefService(params);
        expect(first).toMatchObject({ solanaSlot: null, solanaSlotObservedAtIso: null, cached: false });
        expect(await runExecutiveBriefService(params)).toEqual({ ...first, cached: true });
      }
    }
    expect(mocks.pingSolanaRpc).toHaveBeenCalledTimes(attempts);
    expect(mocks.runExecutionMatrixService).toHaveBeenCalledTimes(attempts);
    expect(mocks.runBacktestService).toHaveBeenCalledTimes(attempts / 2);
  });
});
