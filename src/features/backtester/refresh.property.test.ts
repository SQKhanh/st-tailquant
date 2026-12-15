import type { BasketBacktestResult } from '@/domain/backtest/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readClientTabCache, writeClientTabCache } from '../shared/fetchClient';
import { briefBasket, readDeskSnapshot, rememberDesk } from '../shared/briefSnapshot';
import { useBacktestState as mountDesk } from './useBacktestState';

// Run the desk's real request/cache code without a DOM. Fake only hook storage
// and transport. Cleanup cancels the automatic timer as on a route transition.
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

function leave() { cleanup.splice(0).forEach(cancel => cancel()); }
afterEach(() => { leave(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const key = 'backtest:mode=basket&strategy=ema_breakout&capital=10000&feeBps=25&stopLossPct=8&slippageMult=1&executionTiming=close';
const timeframe = '1d · up to 90 bars';
function sample(partial = false) {
  return { mode: 'basket', timeframe, aggregate: 1, limit: 90, basket: {
    strategy: 'ema_breakout', poolCount: partial ? 17 : 18,
    cohortMeta: { timeframe, customCandidates: [], partial, executionTiming: 'close',
      capitalUsd: 10000, feeBps: 25, stopLossPct: 8, positionPct: 50, slippageMultiplier: 1 },
  } };
}

describe('a new Sync supersedes exactly one previous run', () => {
  it.each(['partial', 'stale', '503', 'wrong settings', 'complete'])('%s: no silent rollback on return', async outcome => {
    const prior = sample();
    const other = key.replace('Mult=1', 'Mult=2');
    writeClientTabCache(key, prior);
    writeClientTabCache(other, prior);
    const next = sample(outcome === 'partial');
    if (outcome === 'wrong settings') next.basket.cohortMeta.capitalUsd++;
    const transport = vi.fn(async () => Response.json(
      { ...next, stale: outcome === 'stale' }, { status: outcome === '503' ? 503 : 200 }));
    vi.stubGlobal('fetch', transport);
    const sync = mountDesk().runFetch(undefined, true);
    expect(readClientTabCache(key)).toBeNull();
    await sync;
    expect(transport).toHaveBeenCalledTimes(1);
    expect(readClientTabCache(other)).toBe(prior);

    const held = outcome === 'partial' ? rememberDesk('backtester', '', next.basket as unknown as BasketBacktestResult) : null;
    leave();
    await mountDesk().runFetch();
    expect(transport).toHaveBeenCalledTimes(outcome === 'complete' ? 1 : 2);
    expect(Boolean(readClientTabCache(key))).toBe(outcome === 'complete');
    if (held) expect(briefBasket(readDeskSnapshot(new URL(held, 'https://example.org').search))).toBe(next.basket);
  });

  it('Sync before the scheduled request cancels the duplicate, not the explicit refresh', async () => {
    vi.useFakeTimers();
    let release!: (r: Response) => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    const transport = vi.fn(() => pending);
    vi.stubGlobal('fetch', transport);
    const explicit = mountDesk().runFetch(undefined, true);
    await vi.advanceTimersByTimeAsync(61);
    release(Response.json(sample()));
    await explicit;
    expect(transport).toHaveBeenCalledTimes(1);
    expect(readClientTabCache(key)).toEqual(sample());
  });

  it('an unmounted manual refresh cannot repopulate the cache after a newer non-result', async () => {
    let release!: (r: Response) => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(Response.json({}, { status: 503 })));
    const old = mountDesk().runFetch(undefined, true);
    leave();
    await mountDesk().runFetch(undefined, true);
    release(Response.json(sample()));
    await old;
    expect(readClientTabCache(key)).toBeNull();
  });
});
