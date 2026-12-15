import { afterEach, describe, expect, it, vi } from 'vitest';
import { auditJupiterSlippageCurve, fetchJupiterQuote } from './jupiter';

// Actual TTL and stale-fallback logic, isolated from any external store.
vi.mock('./cache/upstash-redis', () => ({ getUpstashConfig: () => null }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function transport(rewrite: (quote: Record<string, string>) => object | null = q => q) {
  const mock = vi.fn(async (url: string) => {
    const q = new URL(url).searchParams;
    const data = rewrite({
      inputMint: q.get('inputMint')!, outputMint: q.get('outputMint')!,
      inAmount: q.get('amount')!, outAmount: '99900000',
    });
    return data ? Response.json(data) : new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
const curve = (targetMint: string, referencePriceUsd = 10, targetDecimals = 6) =>
  ({ targetMint, targetDecimals, referencePriceUsd, orderTiersUsd: [100,1000] });

describe('Jupiter quote identity and failure isolation', () => {
  it('does not reuse a sell quantity or a decoded buy amount across prices and decimal scales', async () => {
    transport();
    for (const price of [10,20,50]) {
      const r = await auditJupiterSlippageCurve({ ...curve('prices',price), direction: 'sell' });
      expect(r.data.points[0].inputAmountUi).toBe(100/price);
    }
    for (const digits of [5,6,9]) {
      const r = await auditJupiterSlippageCurve(curve('scale',10,digits));
      expect(r.data.points[0].jupiterOutUi).toBe(99900000 / 10 ** digits);
    }
  });

  it('rejects invalid u64 input before fetch, and mismatched, empty and overflowing quote data', async () => {
    const invalid = ['0','','-1','01','1.0','1e3','+1','18446744073709551616'];
    const fetcher = transport();
    for (const input of invalid) await expect(fetchJupiterQuote('A','B',input)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    for (const patch of [...invalid.map(outAmount => ({ outAmount })), { outAmount: 1 },
      { inputMint:'B' }, { outputMint:'A' }, { inAmount:'2' }]) {
      transport(q => ({ ...q, ...patch }));
      await expect(fetchJupiterQuote('A','B','1')).rejects.toThrow();
    }
    transport(q => ({ ...q, outAmount: '18446744073709551615' }));
    expect((await fetchJupiterQuote('A','B','1')).outAmount).toBe('18446744073709551615');
  });

  it('does not fabricate a $100 order from a fraction of an atom or material rounding', async () => {
    transport();
    for (const price of [1000,75,30]) {
      await expect(auditJupiterSlippageCurve({
        ...curve('coarse',price,0), direction:'sell',
      })).rejects.toThrow('$100');
    }
    const r = await auditJupiterSlippageCurve({ ...curve('rounded',30,5), direction:'sell' });
    const base = r.data.points[0];
    expect(base.inputAmountUi).toBe(3.33333);
    expect(base.effectivePrice).toBeCloseTo(99.9 / 3.33333,10);
  });

  it('never substitutes a larger size for a missing or zero baseline; incomplete tiers retry', async () => {
    for (const out of ['', '0']) {
      transport(q => q.inAmount === '100000000' ? out ? { ...q, outAmount: out } : null : q);
      await expect(auditJupiterSlippageCurve(curve('partial' + out))).rejects.toThrow('$100');
    }
    transport(q => q.inAmount === '100000000' ? q : null);
    const result = await auditJupiterSlippageCurve(curve('retry'));
    expect(result.data.points[1].slippageBps).toBeNull();
    transport();
    expect((await auditJupiterSlippageCurve(curve('retry'))).data.points[1].slippageBps).not.toBeNull();
  });

  it('cannot refresh either a raw quote or a curve from stale-on-error memory', async () => {
    const start = Date.now();
    const date = vi.spyOn(Date, 'now').mockReturnValue(start);
    transport();
    await fetchJupiterQuote('raw','B','1');
    await auditJupiterSlippageCurve(curve('stale'));
    transport(() => null);
    for (const age of [60, 300, 899, 901]) {
      date.mockReturnValue(start + age * 1000);
      await expect(fetchJupiterQuote('raw','B','1')).rejects.toThrow();
      await expect(auditJupiterSlippageCurve(curve('stale'))).rejects.toThrow();
    }
  });
});
