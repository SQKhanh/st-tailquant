import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CARRY_CANDIDATE_TOKENS, computeCashAndCarryRow, summarizeCashAndCarryScan,
} from '@/domain/execution/carry-scanner';
import { clearClientTabCache, readClientTabCache, writeClientTabCache } from '../shared/fetchClient';
import { currentScan, useCarryScan as mount } from './useCarryScan';

// Exercise actual cache, timer, abort, and response guards without a browser.
const slot = vi.hoisted(() => ({
  value: null as unknown,
  leave: undefined as (() => void) | undefined,
}));
vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useRef: (current: unknown) => ({ current }),
  useState: () => [slot.value, (value: unknown) => { slot.value = value; }],
  useEffect: (effect: () => (() => void) | undefined) => { slot.leave = effect(); },
}));
afterEach(() => {
  slot.leave?.();
  slot.value = null;
  clearClientTabCache('carry:1000');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function sample(sizeUsd: number, funding = 3) {
  const row = computeCashAndCarryRow({
    token: CARRY_CANDIDATE_TOKENS[0], sizeUsd, spotPriceUsd: 100,
    perpReport: {
      baseSymbol: 'SOL', solanaDexSpotUsd: 100, venueCount: 1, totalOpenInterestUsd: 100,
      totalVolume24hUsd: 100, oiWeightedFundingPct: 0, annualizedFundingPct: funding,
      avgDexBasisBps: 0, regime: 'BALANCED', tickers: [],
    },
    entrySlippageBps: 25, exitSlippageBps: 25,
  });
  return summarizeCashAndCarryScan([row], sizeUsd);
}

describe('Cash-and-Carry panel and exported observation', () => {
  it('admits matching sizes, fees and summaries only, including negative outcomes', () => {
    for (const size of [100, 1000, 5000, 5_000_000]) for (const funding of [-1, 0, 0.5, 3]) {
      const scan = sample(size, funding);
      expect(currentScan({ scan }, size)).toBe(scan);
      expect(currentScan({ scan, stale: false }, size)).toBe(scan);
      expect(currentScan({ scan, stale: true }, size)).toBeNull();
      expect(currentScan({ scan }, size + 1)).toBeNull();
      for (const patch of [
        { rows: [] }, { perpRoundTripTakerBps: 0 }, { bestCarrySymbol: 'OTHER' },
        { positiveCount: 5 }, { bestNetCarryPct: 99 },
        ...[{ sizeUsd: size + 1 }, { perpRoundTripTakerBps: 0 }, { netAnnualizedCarryPct: NaN }]
          .map(change => ({ rows: [{ ...scan.rows[0], ...change }] })),
      ]) expect(currentScan({ scan: { ...scan, ...patch } }, size)).toBeNull();
    }
  });

  it.each([1000, 5000])('never attaches the previous scan to a new $%i execution before debounce', size => {
    vi.useFakeTimers();
    const prior = { orderUsd: 1000 };
    const scan = sample(1000);
    slot.value = { owner: prior, scan, error: null };
    expect(mount(prior, 0).scan).toBe(scan);
    slot.leave?.();
    expect(mount({ orderUsd: size }, 0).scan).toBeNull();
  });

  it('clears immediately on Rescan and ignores a detached success after a failed refresh', async () => {
    vi.useFakeTimers();
    const order = { orderUsd: 1000 };
    const key = 'carry:1000';
    const scan = sample(1000);
    writeClientTabCache(key, { scan });
    let finish!: (value: Response) => void;
    const delayed = new Promise<Response>(resolve => { finish = resolve; });
    const fetch = vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(Response.json({}, { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    const panel = mount(order, 0);
    await vi.advanceTimersByTimeAsync(80);
    expect(slot.value).toMatchObject({ owner: order, scan });
    panel.rescan();
    expect(slot.value).toBeNull();
    expect(readClientTabCache(key)).toBeNull();
    slot.leave?.();
    mount({ orderUsd: 1000 }, 1);
    await vi.advanceTimersByTimeAsync(80);
    expect(slot.value).toMatchObject({ scan: null, error: 'HTTP 503' });
    finish(Response.json({ scan }));
    await vi.advanceTimersByTimeAsync(0);
    expect(slot.value).toMatchObject({ scan: null, error: 'HTTP 503' });
    expect(readClientTabCache(key)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
