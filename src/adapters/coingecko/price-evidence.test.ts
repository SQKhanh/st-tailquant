import { afterEach, expect, it, vi } from 'vitest';
import { cgFetch } from './client';
import { getBatchSolanaTokenPrices } from './tokens-rwa';

vi.mock('./client', () => ({ cgFetch: vi.fn() }));
vi.mock('../cache/upstash-redis', () => ({ getUpstashConfig: () => null }));
afterEach(() => vi.restoreAllMocks());

it('execution skips stale-on-error prices while ordinary callers retain the fallback', async () => {
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  vi.mocked(cgFetch).mockResolvedValueOnce({ data: { attributes: { token_prices: { A:'19', B:'Infinity' } } } })
    .mockRejectedValue(new Error('simulated outage'));
  const batch = ['A','B'];
  expect((await getBatchSolanaTokenPrices(batch,true)).A.priceUsd).toBe(19);
  for (const seconds of [46, 600, 899]) {
    clock.mockReturnValue(start + seconds * 1000);
    expect(await getBatchSolanaTokenPrices(batch,true)).toEqual({});
    expect(Object.keys(await getBatchSolanaTokenPrices(batch))).toEqual(['A']);
  }
});
