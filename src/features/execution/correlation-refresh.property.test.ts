import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCorrelation as renderCorrelation } from './useCorrelation';

// Drive the actual hook with deferred HTTP, including transports which finish
// even when aborted. Retain state slots; rerun an effect only on owner change.
const runtime = vi.hoisted(() => ({
  slots: [] as unknown[], cursor: 0, previous: undefined as unknown,
  cleanup: undefined as (() => void) | undefined,
}));
vi.mock('react', () => ({
  useState(initial: unknown) {
    const n = runtime.cursor++;
    if (n === runtime.slots.length) runtime.slots.push(initial);
    return [runtime.slots[n], (v: unknown) => {
      runtime.slots[n] = typeof v === 'function' ? v(runtime.slots[n]) : v;
    }];
  },
  useEffect(effect: () => () => void, [owner]: unknown[]) {
    if (owner === runtime.previous) return;
    runtime.cleanup?.();
    runtime.previous = owner;
    runtime.cleanup = effect();
  },
}));
function render() {
  runtime.cursor = 0;
  return renderCorrelation();
}

const pending: Array<{ days: number; signal: AbortSignal; resolve: (response: Response) => void }> = [];
const advance = () => vi.advanceTimersByTimeAsync(10);
function answer(n: number, source: number | 'error' | 'stale' | 'foreign' | 'expired' = pending[n].days) {
  const data = source === 'error' ? { error: 'Incomplete history' } : {
    days: typeof source === 'number' ? source : pending[n].days,
    stale: source === 'stale', skippedSymbols: ['BONK'],
    freshUntil: Date.now() + (source === 'expired' ? 0 : 60000),
    matrix: { benchmarkSymbol: source === 'foreign' ? 'JUP' : 'SOL', symbols: ['SOL', 'WIF', 'JUP'], pearsonMatrix: [[1, 0, 0]] },
  };
  pending[n].resolve(Response.json(data, { status: source === 'error' ? 502 : 200 }));
  return vi.advanceTimersByTimeAsync(0);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => new Promise<Response>(resolve => {
    pending.push({ days: Number(url.split('=')[1]), signal: init.signal as AbortSignal, resolve });
  }));
});
afterEach(() => {
  runtime.cleanup?.();
  runtime.previous = runtime.cleanup = undefined;
  pending.length = runtime.slots.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Correlation follows the selected window, not an execution order', () => {
  it.each([30, 60, 90] as const)('keeps one owner for %id across repeat presses and renders', async days => {
    render().selectDays(days);
    render();
    await advance();
    expect(pending.map(r => r.days)).toEqual([days]);
    await answer(0);
    const matrix = render().data?.matrix;
    expect(matrix?.pearsonMatrix[0][1]).toBe(0);
    for (let i = 0; i < 9; i++) {
      render().selectDays(days);
      expect(render().loading).toBe(false);
      expect(render().data?.matrix).toBe(matrix);
      await advance();
    }
    expect(pending).toHaveLength(1);
  });

  it.each(['error', 'stale', 'foreign', 'expired', 60] as const)('rejects %s for the new lookback and recovers on Reload', async failure => {
    render();
    await advance();
    await answer(0);
    render().selectDays(30);
    expect(render()).toMatchObject({ days: 30, loading: true, data: null });
    await advance();
    await answer(1, failure);
    expect(render()).toMatchObject({ days: 30, loading: false, data: null });
    expect(render().error).toBeTruthy();
    render().reload();
    expect(render()).toMatchObject({ loading: true, data: null, error: null });
    await advance();
    await answer(2);
    expect(render().data?.skippedSymbols).toEqual(['BONK']);
    expect(pending.map(r => r.days)).toEqual([60, 30, 30]);
  });

  it.each([true, false])('late manual results cannot reclaim an A→B→A request (failure=%s)', async fail => {
    render();
    await advance();
    await answer(0);
    render().reload();
    expect(render().data).toBeNull();
    await advance();
    for (const d of [90, 60] as const) {
      render().selectDays(d);
      expect(render().data).toBeNull();
      await advance();
    }
    expect(pending.slice(1).map(r => r.signal.aborted)).toEqual([true, true, false]);
    await answer(3);
    const winner = render().data;
    expect(winner?.days).toBe(60);
    await answer(2);
    await answer(1, fail ? 'error' : 60);
    expect(render().data).toBe(winner);
    expect(render().error).toBeNull();
  });
});
