import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { ServiceHttpError } from '@/services/telemetry';

const mocks = vi.hoisted(() => ({
  getSystemHealthReport: vi.fn(),
  runLpService: vi.fn(),
  runBacktestService: vi.fn(),
  runWalletAuditService: vi.fn(),
  buildBlinkGetPayload: vi.fn(),
  buildBlinkPostPayload: vi.fn(),
  resolvePublicActionOrigin: vi.fn(),
}));

vi.mock('@/services/health.service', () => ({
  getSystemHealthReport: mocks.getSystemHealthReport,
}));

vi.mock('@/services/lp.service', () => ({
  runLpService: mocks.runLpService,
}));

vi.mock('@/services/backtest.service', () => ({
  runBacktestService: mocks.runBacktestService,
}));

vi.mock('@/services/wallet-audit.service', () => ({
  runWalletAuditService: mocks.runWalletAuditService,
}));

vi.mock('@/services/blink.service', () => ({
  buildBlinkGetPayload: mocks.buildBlinkGetPayload,
  buildBlinkPostPayload: mocks.buildBlinkPostPayload,
  resolvePublicActionOrigin: mocks.resolvePublicActionOrigin,
}));

import { GET as getHealth } from './health/route';
import { GET as getLp } from './lp/route';
import { GET as getBacktest } from './backtest/route';
import { GET as getWallet } from './wallet/route';
import { POST as postWalletRollup } from './wallet/rollup/route';
import { GET as getBlink, POST as postBlink } from './actions/quote/[mint]/route';

describe('API Routes: TailQuant v10.0 HTTP Status, Rate-Limit, Scrubbing & Caching Contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns /api/health with X-RateLimit-Reset headers and zero 503 negative CDN cache', async () => {
    mocks.getSystemHealthReport.mockResolvedValueOnce({
      ok: false,
      version: '13.2.0',
      commitSha: 'local',
      upstashConfigured: false,
      cacheBackend: 'memory-lru',
      timestamp: new Date().toISOString(),
      latencyMs: 12,
      services: {
        coingecko: { ok: false, tier: 'pro', status: 503 },
        solanaRpc: { ok: true, slot: 12345 },
        jupiter: { ok: true, solOutUsdc: 62 },
      },
    });
    const res503 = await getHealth(new Request('http://localhost:3002/api/health'));
    expect(res503.status).toBe(503);
    expect(res503.headers.get('Cache-Control')).toBe('no-store');
    expect(res503.headers.get('X-RateLimit-Reset')).toBeTruthy();

    mocks.getSystemHealthReport.mockResolvedValueOnce({
      ok: true,
      version: '13.2.0',
      commitSha: 'local',
      upstashConfigured: false,
      cacheBackend: 'memory-lru',
      timestamp: new Date().toISOString(),
      latencyMs: 12,
      services: {
        coingecko: { ok: true, tier: 'pro', status: 200 },
        solanaRpc: { ok: true, slot: 12345 },
        jupiter: { ok: true, solOutUsdc: 62 },
      },
    });

    const req = new Request('http://localhost:3002/api/health');
    const res = await getHealth(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-RateLimit-Limit')).toBe('120');
    expect(res.headers.get('X-RateLimit-Remaining')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Reset')).toBeTruthy();
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=25');
    const json = (await res.json()) as { version: string; cacheBackend: string };
    expect(json.version).toBe('13.2.0');
    expect(json.cacheBackend).toBe('memory-lru');
  });

  it('propagates 400 validation, 404 CoinGecko status, and scrubbed upstream errors across routes', async () => {
    mocks.runLpService.mockRejectedValue(new ServiceHttpError(400, 'LP lower price ratio must be strictly below upper ratio (lower < upper).'));
    const lpRes = await getLp(new Request('http://localhost:3002/api/lp?lower=1.5&upper=0.8'));
    expect(lpRes.status).toBe(400);
    expect(lpRes.headers.get('X-RateLimit-Limit')).toBe('90');

    const err404 = Object.assign(new Error('CoinGecko 404 at https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/missing key=CG-SECRET123456'), {
      status: 404,
    });
    mocks.runBacktestService.mockRejectedValue(err404);
    const btRes = await getBacktest(new Request(`http://localhost:3002/api/backtest?pool=${SOL_MINT}`));
    expect(btRes.status).toBe(404);
    const btJson = (await btRes.json()) as { error: string };
    expect(btJson.error).not.toContain('CG-SECRET');
    expect(btJson.error).not.toContain('pro-api.coingecko.com');
  });

  it('enforces Cache-Control: no-store on /api/wallet & /api/actions and forwards 400/502 properly', async () => {
    mocks.runWalletAuditService.mockResolvedValue({ report: { isEmptyWallet: true }, stressScenarios: [] });
    const wRes = await getWallet(new Request('http://localhost:3002/api/wallet?address=11111111111111111111111111111111'));
    expect(wRes.status).toBe(200);
    expect(wRes.headers.get('Cache-Control')).toBe('no-store');

    mocks.resolvePublicActionOrigin.mockReturnValue('https://st-tailquant.vercel.app');
    mocks.buildBlinkGetPayload.mockRejectedValue(new ServiceHttpError(400, 'Cannot swap USDC into USDC'));
    const bGet = await getBlink(new Request(`http://localhost:3002/api/actions/quote/${USDC_MINT}`), {
      params: Promise.resolve({ mint: USDC_MINT }),
    });
    expect(bGet.status).toBe(400);

    mocks.buildBlinkPostPayload.mockRejectedValue(new ServiceHttpError(502, 'Swap tx missing'));
    const bPost = await postBlink(
      new Request(`http://localhost:3002/api/actions/quote/${SOL_MINT}`, {
        method: 'POST',
        body: JSON.stringify({ account: '11111111111111111111111111111111' }),
      }),
      { params: Promise.resolve({ mint: SOL_MINT }) }
    );
    expect(bPost.status).toBe(502);
    expect(bPost.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('[TQ-V121-01] rejects null, array, primitive & malformed JSON on POST /api/wallet/rollup with 400 JSON (never 500)', async () => {
    for (const rawBody of ['null', '[]', '"str"', '123', '{broken']) {
      const res = await postWalletRollup(
        new Request('http://localhost:3002/api/wallet/rollup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: rawBody,
        })
      );
      expect(res.status).toBe(400);
      const errJson = (await res.json()) as { error?: string };
      expect(typeof errJson.error).toBe('string');
      expect(errJson.error!.length).toBeGreaterThan(0);
    }
  });

  it('[HIGH-01] routes never forward client req.signal into shared cached service calls', async () => {
    mocks.runBacktestService.mockResolvedValue({ mode: 'basket', stale: false, basket: { cohortMeta: { partial: false } } });
    mocks.runLpService.mockResolvedValue({ stale: false, freshUntil: Date.now() + 60_000, pool: { address: SOL_MINT } });
    const ac = new AbortController();
    await getBacktest(new Request(`http://localhost:3002/api/backtest?mode=basket`, { signal: ac.signal }));
    await getLp(new Request(`http://localhost:3002/api/lp?mint=${SOL_MINT}`, { signal: ac.signal }));
    expect(mocks.runBacktestService).toHaveBeenCalledTimes(1);
    expect(mocks.runBacktestService.mock.calls[0]?.[2]).toBeUndefined();
    expect(mocks.runLpService).toHaveBeenCalledTimes(1);
    expect(mocks.runLpService.mock.calls[0]?.[2]).toBeUndefined();
  });
});
