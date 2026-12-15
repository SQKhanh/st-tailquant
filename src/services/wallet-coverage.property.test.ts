import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { readWallet, walletEvidence } from '@/domain/portfolio/coverage';
import { buildBriefCsvExport, buildBriefMarkdownSummary } from '@/features/brief/briefExport';
import { runExecutiveBriefService } from './brief.service';
import { runWalletAuditService } from './wallet-audit.service';

const fixture = vi.hoisted(() => ({
  failed: 0, funded: 0, priced: true, atomic: undefined as unknown,
  cg: undefined as unknown, requests: [] as string[],
}));
vi.mock('@/adapters/cache/upstash-redis', () => ({ getUpstashConfig: () => null }));
vi.mock('@/adapters/coingecko/client', () => ({
  cgFetch: async (path: string) => {
    if (path.includes('/balances?')) {
      if (!fixture.cg) throw Error('offline');
      return { data: { attributes: { balances: fixture.cg } } };
    }
    if (path.includes('/token_price/')) {
      fixture.requests.push(path);
      return { data: { attributes: { token_prices: fixture.priced ? { [USDC_MINT]: '1' } : {} } } };
    }
    throw Error('unavailable');
  },
}));
vi.mock('@/adapters/coingecko', async () => ({
  ...await import('@/adapters/coingecko/wallet-pnl'),
  ...await import('@/adapters/coingecko/tokens-rwa'),
  getPoolDetails: async () => null, getTokenMetadataBatch: async () => ({}),
  getFreshSolSpotUsd: async () => fixture.priced ? { data: { priceUsd: 100 } } : null,
}));
vi.mock('./lp.service', () => ({ runLpService: async () => ({}) }));
vi.mock('./backtest.service', () => ({ runBacktestService: async () => ({ mode: 'basket', basket: {} }) }));
vi.mock('./matrix.service', () => ({ runExecutionMatrixService: async () => ({ matrix: { rows: [] } }) }));
vi.mock('./execution.service', () => ({ runExecutionService: async () => ({}) }));

const address = '11111111111111111111111111111111';
const request = { wallet: address, omitBasket: true };
let now = 1_800_000_000_000;
function reset(failed: number, funded: number, priced: boolean) {
  vi.setSystemTime(now += 1_000_000);
  Object.assign(fixture, { failed, funded, priced, atomic: undefined, cg: undefined, requests: [] });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (_: string, options: RequestInit) => {
    const { method, params } = JSON.parse(String(options.body));
    if (method === 'getSlot') return Response.json({ result: 1001 });
    if (method === 'getMultipleAccounts') return Response.json({ result: { value: [] } });
    const key = method === 'getAccountInfo' ? 1 : params[1].programId.startsWith('Tokenkeg') ? 2 : 4;
    if (fixture.failed & key) throw Error('simulated timeout');
    const info = { mint: USDC_MINT, tokenAmount: fixture.atomic ?? { uiAmount: key } };
    const funded = Boolean(fixture.funded & key);
    const value = key === 1 ? (funded ? { lamports: 2e9 } : null) :
      funded ? [{ account: { data: { parsed: { info } } } }] : [];
    return Response.json({ result: { value } });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('distinguishes 128 funding, pricing and missing-source combinations in both caches and exports', async () => {
  for (let mask = 0; mask < 8; mask++) for (let balances = 0; balances < 8; balances++) for (const priced of [false,true]) {
    reset(mask, balances, priced);
    const [a,b] = await Promise.all([runExecutiveBriefService(request), runExecutiveBriefService(request)]);
    const sample = a.wallet.data!;
    expect(sample).toEqual(b.wallet.data);
    const visible = balances & ~mask;
    const tokenBudget = !(mask & 3) && !!visible;
    expect(fixture.requests.length).toBe(Number(tokenBudget));
    const nav = priced ? (visible & 1 ? 200 : 0) + (tokenBudget ? visible & 6 : 0) : 0;
    const status = mask === 0 && !balances ? 'empty' : !nav ? 'unavailable' : mask ? 'partial' : 'complete';
    expect(sample.coverage.status).toBe(status);
    expect(sample.coverage.rpc).toEqual({ native: !(mask & 1), spl: !(mask & 2), token2022: !(mask & 4) });
    expect(sample.report?.totalValueUsd ?? null).toBe(status === 'unavailable' ? null : nav);
    expect(a.wallet.ok).toBe(status !== 'unavailable');
    expect(a.partialFailures.length).toBe(Number(status === 'partial' || status === 'unavailable'));
    expect(a.solanaSlot).toBe(1001);
    if (status !== 'complete') {
      expect(sample.stressScenarios).toEqual([]);
      expect(sample.report ?? {}).not.toHaveProperty('hhiIndex');
      if (visible && status !== 'empty') expect(sample.coverage.observed?.length).toBeGreaterThan(0);
    }
    const view = { generatedAt: a.generatedAtIso, slot: a.solanaSlot, matrix:null, basket:null,
      lpTop:null, lpVolPct:0, lpDailyVolPct:0, topRwas:[], wallet:sample.report, walletCoverage:sample.coverage, walletStress:[] };
    for (const text of [buildBriefCsvExport(view),buildBriefMarkdownSummary(view)]) {
      if (status === 'unavailable') expect(text).toContain('Wallet unavailable');
      if (status === 'empty') expect(text).toContain('Verified empty');
      if (status === 'partial') expect(text).toContain('Partial wallet');
      if (status !== 'empty') expect(text).not.toContain('$0.00');
    }
  }
});

it('rejects malformed/contradictory atomic amounts on each token program rather than proving zero', async () => {
  for (const leg of [2,4]) for (const atomic of [
    { uiAmount:0,amount:'7' }, { uiAmount:7,amount:'0' }, { uiAmount:0,amount:'bad' },
    { uiAmount:0,uiAmountString:'8' }, { uiAmount:null }, { amount:'0' },
    { uiAmount:1,amount:'18446744073709551616' }, { uiAmount:-1 }, { uiAmount:false },
  ]) {
    reset(0, leg, true);
    fixture.atomic = atomic;
    const x = await runWalletAuditService(address);
    expect(x.report).toBeNull();
    expect(x.coverage.rpc[leg === 2 ? 'spl' : 'token2022']).toBe(false);
  }
});

it('retries missing and unpriced sources, keeps real zeros for 45s, and never renews older audit evidence', async () => {
  for (const failed of [0,1,2,4,7]) {
    reset(failed, 2, false);
    expect((await runExecutiveBriefService(request)).wallet.ok).toBe(false);
    fixture.failed = 0; fixture.priced = true;
    const recovered = await runExecutiveBriefService(request);
    expect(recovered.wallet.data?.report?.totalValueUsd).toBe(2);
    for (const t of [30_000,44_999,45_000,59_999,60_000]) {
      vi.setSystemTime(now + t);
      const brief = await runExecutiveBriefService(request);
      expect(brief.wallet.ok).toBe(t < 45_000 || t === 60_000);
      expect(brief.solanaSlot).toBe(1001);
    }
  }
});

it('keeps a priced CG fallback partial, malformed/empty fallback unavailable and never rounds dust to zero', async () => {
  for (const cg of [[], {}, [{ token_address: SOL_MINT, amount: -1 }], [{ token_address: SOL_MINT, amount: 1e-9, price_usd: 100 }]]) {
    reset(7,0,false); fixture.cg = cg;
    const x = await runWalletAuditService(address);
    const ok = Array.isArray(cg) && cg[0]?.amount === 1e-9;
    expect(x.coverage.status).toBe(ok ? 'partial' : 'unavailable');
    expect(walletEvidence(x.report,x.coverage).amount).toBe(ok ? '<$0.01' : 'N/A');
    expect(readWallet({ ...x, stale:true }).report).toBeNull();
    expect(readWallet({ report:x.report }).report).toBeNull();
  }
});
