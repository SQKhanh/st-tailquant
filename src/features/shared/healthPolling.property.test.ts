import { afterEach, expect, it, vi } from 'vitest';
import { readHealthProbe, type HealthProbe } from '@/domain/shared/health';
import { startHealthPolling } from './healthPolling';

const t = 1_700_000_000_000;
function report(mask = 7, time = t, raw = time) {
  return {
    ok: mask === 7, timestamp: new Date(time).toISOString(),
    services: {
      coingecko: { ok: !!(mask & 1), status: mask & 1 ? 200 : 503 },
      solanaRpc: { ok: !!(mask & 2), slot: 1001 },
      jupiter: { ok: !!(mask & 4), solOutUsdc: 6, observedAtMs: raw },
    },
  };
}

it('keeps exactly confirmed service legs until their independent, half-open expiry', () => {
  for (let mask = 0; mask < 8; mask++) {
    for (const lag of [0, 1, 17_000, 29_999]) {
      const payload = report(mask, t, t - lag);
      for (const age of [-1, 0, 1, 59_999 - lag, 60_000 - lag, 59_999, 60_000, 900_000]) {
        const p = readHealthProbe(payload, mask === 7 ? 200 : 503, t + age);
        const valid = age >= 0 && age < 60_000;
        expect(p.coingecko).toBe(valid && !!(mask & 1));
        expect(p.slot).toBe(valid && mask & 2 ? 1001 : null);
        expect(p.solOutUsdc).toBe(valid && mask & 4 && age + lag < 60_000 ? 6 : null);
        expect(p.state === 'Passed').toBe(mask === 7 && valid && age + lag < 60_000);
      }
    }
  }
});

it('never renders impossible values, a malformed clock or a stale envelope as healthy', () => {
  const bad = [null, false, 0, -1, Infinity, '', '6', [], { toString: null }];
  for (const key of ['slot', 'observedAtMs', 'solOutUsdc']) {
    const service = key === 'slot' ? 'solanaRpc' : 'jupiter';
    for (const value of [...bad, ...(key === 'slot' ? [0.5, 2 ** 53] : key === 'observedAtMs' ? [t + 1] : [1e-8, 1e100])]) {
      const body = report();
      Object.assign(body.services[service], { [key]: value });
      const result = readHealthProbe(body, 200, t);
      expect(result.state).toBe('Partial');
      expect(result[service === 'solanaRpc' ? 'slot' : 'solOutUsdc']).toBeNull();
    }
  }
  for (const timestamp of [...bad, '2023-02-30T12:34:56.000Z', new Date(t + 1).toISOString()]) {
    expect(readHealthProbe({ ...report(), timestamp }, 200, t)).toMatchObject({ state: 'Unavailable', slot: null, solOutUsdc: null });
  }
  expect(readHealthProbe({ ...report(), stale: true }, 200, t)).toMatchObject({ state: 'Expired', slot: null, solOutUsdc: null });
  for (const status of [204, 429, 500, 503]) {
    expect(readHealthProbe(report(), status, t)).toMatchObject({ state: 'Unavailable', slot: null, solOutUsdc: null });
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function browser() {
  vi.useFakeTimers({ now: t });
  vi.setSystemTime(t);
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const pending: Array<(response: Response) => void> = [];
  const fetch = vi.fn(() => new Promise<Response>(resolve => pending.push(resolve)));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('fetch', fetch);
  const seen: HealthProbe[] = [];
  const stop = startHealthPolling(p => seen.push(p));
  return {
    doc, seen, stop, fetch,
    visible: () => doc.dispatchEvent(new Event('visibilitychange')),
    respond: async (i: number, mask: number, time = Date.now(), raw = time) => {
      pending[i](Response.json(report(mask, time, raw), { status: mask === 7 ? 200 : 503 }));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

it('latest request wins regardless of completion order, failed probes revoke and unmount silences', async () => {
  for (let mask = 0; mask < 8; mask++) {
    for (const order of [[0, 1], [1, 0]]) {
      const b = browser();
      b.visible();
      for (const i of order) await b.respond(i, i === 1 ? mask : 7 - mask);
      expect(b.seen).toEqual([readHealthProbe(report(mask), mask === 7 ? 200 : 503, t)]);
      b.visible();
      await vi.advanceTimersByTimeAsync(1);
      await b.respond(2, 0);
      expect(b.seen.at(-1)).toMatchObject({ state: 'Failed', solOutUsdc: null, slot: null });
      b.visible();
      await b.respond(3, 7, t);
      expect(b.seen.at(-1)?.state).toBe('Expired');
      b.visible();
      await b.respond(4, 7);
      expect(b.seen.at(-1)?.state).toBe('Passed');
      b.visible();
      b.stop();
      await b.respond(5, 0);
      expect(b.seen).toHaveLength(4);
      expect(vi.getTimerCount()).toBe(0);
    }
  }
});

it('never polls to expire, never polls hidden tabs and fails closed if transport hangs', async () => {
  const b = browser();
  await b.respond(0, 7, t - 100, t - 20_000);
  await vi.advanceTimersByTimeAsync(39_999);
  expect(b.seen.at(-1)?.state).toBe('Passed');
  await vi.advanceTimersByTimeAsync(1);
  expect(b.seen.at(-1)).toMatchObject({ state: 'Partial', slot: 1001, solOutUsdc: null });
  await vi.advanceTimersByTimeAsync(19_900);
  expect(b.seen.at(-1)).toMatchObject({ state: 'Expired', slot: null, solOutUsdc: null });
  expect(b.fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(b.fetch).toHaveBeenCalledTimes(2);
  await b.respond(1, 7);
  b.visible();
  await vi.advanceTimersByTimeAsync(12_000);
  expect(b.seen.at(-1)).toMatchObject({ state: 'Unavailable', slot: null, solOutUsdc: null });
  await b.respond(2, 7);
  expect(b.seen.at(-1)?.state).toBe('Unavailable');
  b.doc.hidden = true;
  b.visible();
  await vi.advanceTimersByTimeAsync(180_000);
  expect(b.fetch).toHaveBeenCalledTimes(3);
  b.stop();
});
