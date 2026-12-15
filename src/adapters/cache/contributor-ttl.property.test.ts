import { afterEach, it, expect, vi } from 'vitest';
import { withTtlCache } from './index';

vi.mock('./upstash-redis', () => ({ getUpstashConfig: () => null }));
const t = 1_800_000_000_000;
afterEach(() => { vi.useRealTimers(); });

it('caps only an opted-in key at the input deadline, for both the initial report and all waiters', async () => {
  vi.useFakeTimers();
  for (const deadline of [1, 12_000, 60_000, 180_001]) for (const cap of [true, false]) {
    vi.setSystemTime(t);
    const load = vi.fn(async () => ({ deadline: Date.now() + deadline }));
    const key = 'source-expiry:' + deadline + cap;
    const read = () => withTtlCache(key, 180_000, load, cap
      ? { expiresAt: (v: { deadline: number }) => v.deadline } : undefined);
    const expiresAt = t + (cap ? Math.min(deadline, 180_000) : 180_000);
    expect((await read()).expiresAt).toBe(expiresAt);
    vi.setSystemTime(expiresAt - 1);
    expect(await read()).toMatchObject({ cached: true, stale: false, fetchedAt: t, expiresAt });
    vi.setSystemTime(expiresAt);
    const pair = await Promise.all([read(), read()]);
    expect(load).toHaveBeenCalledTimes(2);
    for (const r of pair) expect(r).toMatchObject({ fetchedAt: expiresAt, stale: false });
  }
});

it('does not retain already expired or invalid source clocks as a fresh hit', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(t);
  for (const deadline of [t - 1, t, NaN, Infinity]) {
    const load = vi.fn(async () => deadline);
    for (let i = 0; i < 2; i++) {
      const hit = await withTtlCache('invalid-expiry:' + deadline, 180_000, load, { expiresAt: n => n });
      expect(hit.stale).toBe(true);
    }
    expect(load).toHaveBeenCalledTimes(2);
  }
});
