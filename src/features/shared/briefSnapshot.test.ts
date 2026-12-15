import { describe, expect, it, vi } from 'vitest';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { readClientTabCache, writeClientTabCache } from './fetchClient';
import { briefBasket, readDeskSnapshot, rememberDesk, updateCurrentBasket } from './briefSnapshot';

const old = { poolCount: 3 } as BasketBacktestResult;
const fresh = { poolCount: 5 } as BasketBacktestResult;
const search = (url: string) => new URL(url, 'https://example.org').search;

describe('Same-tab basket handoff', () => {
  it('never admits a future or expired run from the tab cache', () => {
    const clock = vi.spyOn(Date, 'now');
    try {
      for (const age of [-1, 0, 29_999, 30_000, 30_001]) {
        clock.mockReturnValue(100_000);
        writeClientTabCache('test:run', fresh);
        clock.mockReturnValue(100_000 + age);
        expect(readClientTabCache('test:run')).toBe(age >= 0 && age < 30_000 ? fresh : null);
      }
    } finally {
      clock.mockRestore();
    }
  });
  it('keeps the loaded run across refresh, without embedding data or parameters in the URL', () => {
    updateCurrentBasket(old);
    const url = rememberDesk('backtester', '?tab=backtester&cap=15000');
    updateCurrentBasket();
    expect(url).not.toContain('15000');
    expect(url).not.toContain('poolCount');
    expect(briefBasket(readDeskSnapshot(search(url)), fresh)).toBe(old);
    expect(readDeskSnapshot(search(url)).search).toContain('cap=15000');
    expect(briefBasket(readDeskSnapshot(search(url)), fresh)).toBe(old);
  });

  it('does not attach the newest run to an older history entry or silently switch to a default', () => {
    updateCurrentBasket(old);
    const prior = rememberDesk('backtester', '');
    updateCurrentBasket(fresh);
    const current = rememberDesk('backtester', '');
    for (const missing of [search(prior), '?from=desk', '?from=desk&view=expired']) {
      const desk = readDeskSnapshot(missing);
      expect(desk.origin).toBe('missing');
      expect(briefBasket(desk, fresh)).toBeNull();
    }
    expect(briefBasket(readDeskSnapshot(search(current)), old)).toBe(fresh);
  });

  it('distinguishes a loading or single-pool view from a direct visit or other desk', () => {
    updateCurrentBasket();
    const pending = readDeskSnapshot(search(rememberDesk('backtester', '')));
    expect(pending.origin).toBe('not-ready');
    expect(briefBasket(pending, fresh)).toBeNull();
    expect(briefBasket(readDeskSnapshot(''), fresh)).toBe(fresh);
    const omitted = readDeskSnapshot('?basket=omit');
    expect(omitted.origin).toBe('omitted');
    expect(briefBasket(omitted, fresh)).toBeNull();
    updateCurrentBasket(old);
    expect(briefBasket(readDeskSnapshot(search(rememberDesk('lp', ''))), fresh)).toBe(fresh);
  });
});
