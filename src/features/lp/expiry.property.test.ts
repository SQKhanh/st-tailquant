import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_TOKENS, USDC_MINT } from '@/domain/shared/presets';
import { dispatchDeskCommand } from '../shared/deskCommands';
import { clearClientTabCache } from '../shared/fetchClient';
import { useLpState as planner } from './useLpState';

// Retain the hook's state across explicit renders. The real desk listener and
// audit serializer run against local events and an inert download sink.
const view = vi.hoisted(() => ({ values: [] as unknown[], i: 0, cleanups: [] as (() => void)[] }));
vi.mock('react', () => ({
  useRef: (current: unknown) => ({ current }),
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useState: (value: unknown) => {
    const i = view.i++;
    if (!(i in view.values)) view.values[i] = value;
    return [view.values[i], (next: unknown) => {
      view.values[i] = typeof next === 'function' ? next(view.values[i]) : next;
    }];
  },
  useEffect: (effect: () => (() => void) | undefined) => {
    const stop = effect();
    if (stop) view.cleanups.push(stop);
  },
}));

function render() {
  view.cleanups.splice(0).forEach(stop => stop());
  view.i = 0;
  return planner();
}
const token = PRESET_TOKENS[0];
const deadline = 1_800_000_000_000;
let desk: ReturnType<typeof planner>;
let capture: Blob | undefined;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(deadline - 10);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://localhost' } }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { createElement: () => ({ click() {} }) }));
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { capture = blob as Blob; return 'blob:test'; });
  const pair = { address: token.defaultPool, baseMint: token.mint, quoteMint: USDC_MINT,
    name: 'SOL / USDC', dex: 'orca', reserveUsd: 1e6, volume24hUsd: 50000, feeTierBps: 25 };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    mint: token.mint, stale: false, freshUntil: deadline, referencePool: pair,
    volatility: { annualizedVol: 0.5, annualizedVolPct: 50 }, pools: [pair],
  })));
  await render().fetchLp(undefined, true);
  desk = render();
  expect(desk.data?.freshUntil).toBe(deadline);
});
afterEach(() => {
  view.cleanups.splice(0).forEach(stop => stop());
  view.values.length = 0;
  capture = undefined;
  clearClientTabCache('/api/lp?mint=' + token.mint + '&capital=10000&horizon=30&lower=0.8000&upper=1.2500');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('LP observation keeps its absolute deadline after loading', () => {
  for (const action of ['button', 'keyboard']) {
    it.each([-1, 0, 1, 721, 2246])(action + ' at deadline %dms with sleeping timers', async delta => {
      vi.setSystemTime(deadline + delta);
      // Cross the deadline during bundle construction, after the action check.
      if (delta === -1) Object.defineProperty(window.location, 'origin', {
        get() { vi.setSystemTime(deadline + 1); return 'http://localhost'; },
      });
      if (action === 'button') desk.exportLpBundle();
      else dispatchDeskCommand('lp', 'export');
      if (delta < 0) {
        const receipt = JSON.parse(await capture!.text());
        expect(Date.parse(receipt.generatedAtIso)).toBe(deadline + delta);
        expect(receipt.outputs.lp.freshUntil).toBe(deadline);
      } else {
        expect(capture).toBeUndefined();
        expect(render().error).toMatch(/expired/);
      }
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  }

  it.each(['timer', 'pageshow', 'visibilitychange'])('retires on %s, with no new reads', mode => {
    vi.advanceTimersByTime(9);
    expect(render().data).not.toBeNull();
    if (mode === 'timer') vi.advanceTimersByTime(1);
    else {
      vi.setSystemTime(deadline + 721);
      (mode === 'pageshow' ? window : document).dispatchEvent(new Event(mode));
    }
    // A clock correction after expiry must not resurrect the retired snapshot.
    vi.setSystemTime(deadline - 1);
    const after = render();
    expect(after.data).toBeNull();
    expect(after.loading).toBe(false);
    expect(after.error).toMatch(/expired/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('one LP scenario per Audit', () => {
  it('uses the active inputs and recalculated reports without redating or mutating the source', async () => {
    const bars = Array.from({ length: 72 }, (_, h) => ({
      timestamp: 1_796_212_800 + h * 3600, open: 100, high: 102, low: 98, close: 100 + Math.sin(h), volume: 500,
    }));
    const original = {
      ...desk.data, fetchedAt: deadline - 60_000, ohlcvBars: bars,
      capitalUsd: 10_000, lowerRatio: 0.8, upperRatio: 1.25, horizonDays: 30,
      evaluations: desk.evaluations, ilCurve: desk.ilCurve, hedgedCarry: desk.liveHedgedCarry,
      empiricalReplay: { old: true }, rangeFrontier: { old: true },
    };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(original));
    await desk.fetchLp(undefined, true);
    const loaded = render().data;
    for (const [lower, upper] of [[-1, 1], [-80, 120], [10, 40], [-20, 25]]) {
      for (const days of [7, 30, 90]) {
        for (const amount of [100, 25_100, 10_000_000]) {
          desk.setCapitalInput(String(amount));
          desk.setLowerPct(lower);
          desk.setUpperPct(upper);
          desk.setHorizonDays(days);
          const now = render();
          capture = undefined;
          if (days === 7) now.exportLpBundle();
          else dispatchDeskCommand('lp', 'export');
          const bundle = JSON.parse(await capture!.text());
          const { lp, liveHedgedCarry, liveEmpiricalReplay, liveRangeFrontier } = bundle.outputs;
          expect(bundle.inputs).toMatchObject({ capitalUsd: amount, horizonDays: days, lowerPct: lower, upperPct: upper });
          expect(lp).toMatchObject({ capitalUsd: amount, horizonDays: days, lowerRatio: 1 + lower / 100,
            upperRatio: 1 + upper / 100, fetchedAt: original.fetchedAt, freshUntil: deadline });
          expect(lp.evaluations).toEqual(now.evaluations);
          expect(lp.ilCurve).toEqual(now.ilCurve);
          expect(lp.hedgedCarry).toEqual(liveHedgedCarry);
          expect(lp.empiricalReplay).toEqual(liveEmpiricalReplay);
          expect(lp.rangeFrontier).toEqual(liveRangeFrontier);
          expect(lp.hedgedCarry.effectiveRangeFeeAprPct).toBe(lp.evaluations[0].effectiveRangeFeeAprPct);
          expect(lp.empiricalReplay.netEmpiricalReturnPct).toBeCloseTo(100 * lp.empiricalReplay.netEmpiricalPnlUsd / amount, 10);
          expect(lp.rangeFrontier.rows).toHaveLength(5);
          expect(now.data).toBe(loaded);
        }
      }
    }
    expect(loaded).toEqual(JSON.parse(JSON.stringify(original)));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('blocks unsupported drafts through button and keyboard; recovery needs no new market data', async () => {
    for (const raw of ['', '0', '99', '100.5', '10000001', '10000100', 'NaN', '10000000.00000000001']) {
      desk.setCapitalInput(raw);
      const editing = render();
      expect(editing.capitalWarning).toBeTruthy();
      expect(editing.data).toBeNull();
      expect(editing.evaluations).toEqual([]);
      editing.exportLpBundle();
      dispatchDeskCommand('lp', 'export');
      dispatchDeskCommand('lp', 'refresh');
      expect(capture).toBeUndefined();
    }
    desk.setCapitalInput('10000000');
    render().exportLpBundle();
    expect(JSON.parse(await capture!.text()).outputs.lp).toMatchObject({
      capitalUsd: 10_000_000, freshUntil: deadline, empiricalReplay: null, rangeFrontier: null,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
