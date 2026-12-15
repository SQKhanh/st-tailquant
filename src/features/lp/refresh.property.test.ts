import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_TOKENS, USDC_MINT } from '@/domain/shared/presets';
import { clearClientTabCache, readClientTabCache, writeClientTabCache } from '../shared/fetchClient';
import { useLpState as mountPlanner } from './useLpState';

// Exercise the actual hook's fetch, cache and effect lifetime in a Node test.
const cleanup = vi.hoisted(() => [] as Array<() => void>);
vi.mock('react', () => ({
  useRef: (current: unknown) => ({ current }),
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useState: (value: unknown) => [value, () => {}],
  useEffect: (effect: () => (() => void) | undefined) => {
    const cancel = effect();
    if (cancel) cleanup.push(cancel);
  },
}));
vi.mock('../shared/deskCommands', () => ({ useDeskCommandListener() {}, notifyDeskSynced() {} }));
const [a, b] = PRESET_TOKENS;
function key(mint: string) {
  return '/api/lp?mint=' + mint + '&capital=10000&horizon=30&lower=0.8000&upper=1.2500';
}
function report(token = a, quote = false) {
  const pair = { address: token.defaultPool, baseMint: quote ? USDC_MINT : token.mint,
    quoteMint: quote ? token.mint : USDC_MINT };
  return { mint: token.mint, stale: false, poolAddress: pair.address,
    referencePool: { ...pair }, pools: [pair] };
}
function leave() { cleanup.splice(0).forEach(cancel => cancel()); }
afterEach(() => {
  leave();
  for (const { mint } of [a, b]) clearClientTabCache(key(mint));
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('LP observations are scoped to the requested mint and current request', () => {
  it.each(['503', 'stale', 'unknown freshness', 'wrong mint', 'wrong pair', 'wrong row', 'orphan reference',
    'missing sides', 'base', 'quote'])('%s after explicit Refresh', async outcome => {
    const other = report(b);
    writeClientTabCache(key(a.mint), report());
    writeClientTabCache(key(b.mint), other);
    const next = report(a, outcome === 'quote');
    if (outcome === 'stale') next.stale = true;
    if (outcome === 'unknown freshness') Reflect.deleteProperty(next, 'stale');
    if (outcome === 'wrong mint') next.mint = b.mint;
    if (outcome === 'wrong pair') next.referencePool.baseMint = b.mint;
    if (outcome === 'wrong row') next.pools.push(report(b).pools[0]);
    if (outcome === 'orphan reference') next.referencePool.address = b.defaultPool;
    if (outcome === 'missing sides') next.pools[0].baseMint = next.referencePool.baseMint = '';
    const valid = outcome === 'base' || outcome === 'quote';
    const transport = vi.fn(async () => Response.json(next, { status: outcome === '503' ? 503 : 200 }));
    vi.stubGlobal('fetch', transport);
    const refresh = mountPlanner(a.mint).fetchLp(undefined, true);
    expect(readClientTabCache(key(a.mint))).toBeNull();
    await refresh;
    expect(readClientTabCache(key(a.mint))).toEqual(valid ? next : null);
    leave();
    await mountPlanner(b.mint).fetchLp();
    expect(readClientTabCache(key(b.mint))).toBe(other);
    leave();
    await mountPlanner(a.mint).fetchLp();
    expect(transport).toHaveBeenCalledTimes(valid ? 1 : 2);
  });

  it('never silently refreshes or reissues an expired input from the tab cache', async () => {
    vi.useFakeTimers();
    const deadline = Date.now() + 500;
    const observed = { ...report(), freshUntil: deadline };
    const transport = vi.fn(async () => Response.json(observed));
    vi.stubGlobal('fetch', transport);
    for (const delta of [-1, 0, 1]) {
      vi.setSystemTime(deadline + delta);
      writeClientTabCache(key(a.mint), observed);
      const desk = mountPlanner(a.mint);
      await desk.fetchLp();
      expect(readClientTabCache(key(a.mint))).toEqual(delta < 0 ? observed : null);
      expect(transport).toHaveBeenCalledTimes(delta + 1);
      await desk.fetchLp(undefined, true);
      expect(readClientTabCache(key(a.mint))).toEqual(delta < 0 ? observed : null);
      leave();
    }
  });

  it('discards a mismatched cache entry and rejects a late success after leaving', async () => {
    writeClientTabCache(key(a.mint), report(b));
    let release!: (r: Response) => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    const transport = vi.fn().mockResolvedValueOnce(Response.json(report())).mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json({}, { status: 503 }));
    vi.stubGlobal('fetch', transport);
    const desk = mountPlanner(a.mint);
    await desk.fetchLp();
    expect(transport).toHaveBeenCalledTimes(1);
    const old = desk.fetchLp(undefined, true);
    leave();
    await mountPlanner(a.mint).fetchLp(undefined, true);
    release(Response.json(report()));
    await old;
    expect(readClientTabCache(key(a.mint))).toBeNull();
  });

  it.each([0, 1, 59])('explicit refresh at +%dms supersedes the debounce', async ms => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => Response.json({}, { status: 503 }));
    vi.stubGlobal('fetch', transport);
    const desk = mountPlanner(a.mint);
    await vi.advanceTimersByTimeAsync(ms);
    await desk.fetchLp(undefined, true);
    await vi.advanceTimersByTimeAsync(60);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
