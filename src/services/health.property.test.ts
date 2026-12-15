import { afterEach, expect, it, vi } from 'vitest';
import { pingJupiter } from '@/adapters/jupiter';
import { getSystemHealthReport } from './health.service';

const m = vi.hoisted(() => ({ cg: vi.fn(), rpc: vi.fn() }));
vi.mock('@/adapters/coingecko', () => ({ pingCoinGecko: m.cg }));
vi.mock('@/adapters/solana-rpc', () => ({ pingSolanaRpc: m.rpc }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('a thrown provider does not resurrect a cached pass, poison recovery, or erase independent receipts', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const fetch = vi.fn(async (uri: string) => {
    const q = new URL(uri).searchParams;
    expect(q.get('amount')).toBe('100000000');
    return Response.json({
      inputMint: q.get('inputMint'), outputMint: q.get('outputMint'),
      inAmount: q.get('amount'), outAmount: '6000000',
    });
  });
  vi.stubGlobal('fetch', fetch);
  const valid = { ok: true, tier: 'demo', status: 200 };
  m.cg.mockResolvedValue(valid);
  m.rpc.mockResolvedValue({ ok: true, slot: 1001 });
  let start = 1_700_000_000_000;
  for (const rawAge of [0, 15_000, 29_999]) {
    for (const age of [30_000, 59_999, 60_000, 899_999, 900_000]) {
      vi.clearAllMocks();
      start += 1_200_000;
      vi.setSystemTime(start - rawAge);
      await pingJupiter();
      vi.setSystemTime(start);
      const first = await getSystemHealthReport();
      expect(first.services.jupiter.observedAtMs).toBe(start - rawAge);
      vi.setSystemTime(start + 29_999);
      expect(await getSystemHealthReport()).toEqual({ ...first, cached: true });
      m.cg.mockRejectedValueOnce(new Error('offline'));
      vi.setSystemTime(start + age);
      const pair = await Promise.all([getSystemHealthReport(), getSystemHealthReport()]);
      for (const value of pair) {
        expect(value.ok).toBe(false);
        expect(value.timestamp).toBe(new Date().toISOString());
        expect(value.services.coingecko.ok).toBe(false);
        expect(value.services.solanaRpc.slot).toBe(1001);
        expect(value.services.jupiter.observedAtMs).toBe(start + age);
      }
      vi.setSystemTime(start + age + 1);
      expect((await getSystemHealthReport()).ok).toBe(true);
      expect(m.cg).toHaveBeenCalledTimes(3);
      expect(m.rpc).toHaveBeenCalledTimes(3);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  }
});
