import {
  checking, freshProbeTime, PROBE_WINDOW_MS, readHealthProbe, type HealthProbe,
} from '@/domain/shared/health';

// Only the newest request may publish. A watchdog is a local failure boundary,
// not a retry; expiry never starts a second probe or advances the desk clock.
export function startHealthPolling(publish: (probe: HealthProbe) => void) {
  let request: AbortController | null = null;
  let watchdog: ReturnType<typeof setTimeout>;
  let expiry: ReturnType<typeof setTimeout>;
  let floor = 0;
  let current = checking;

  const scheduleExpiry = () => {
    clearTimeout(expiry);
    const at = current.jupiterAt ?? current.at;
    if (at !== null) expiry = setTimeout(expire, at + PROBE_WINDOW_MS - Date.now());
  };
  const commit = (next: HealthProbe) => {
    current = next;
    publish(next);
    scheduleExpiry();
  };
  function expire() {
    if (current.at === null) return;
    const now = Date.now();
    if (!freshProbeTime(current.at, now)) commit({ ...checking, state: 'Expired' });
    else if (current.jupiterAt !== null && !freshProbeTime(current.jupiterAt, now)) {
      commit({ ...current, solOutUsdc: null, jupiterAt: null,
        state: current.coingecko || current.slot !== null ? 'Partial' : 'Failed' });
    } else scheduleExpiry();
  }

  const load = async () => {
    if (document.hidden) return;
    expire();
    request?.abort();
    clearTimeout(watchdog);
    const controller = new AbortController();
    request = controller;
    const finish = (body?: unknown, status = 0) => {
      if (request !== controller) return;
      request = null;
      clearTimeout(watchdog);
      const now = Date.now();
      const next = readHealthProbe(body, status, now, floor);
      // New requests can still return an older CDN success after a failure.
      floor = Math.max(floor, next.at ?? now);
      commit(next);
    };
    watchdog = setTimeout(() => { controller.abort(); finish(); }, 12_000);
    try {
      // A 503 may carry a fresh partial report; do not discard its valid legs.
      const response = await fetch('/api/health', { signal: controller.signal });
      if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) return finish();
      finish(await response.json(), response.status);
    } catch {
      finish();
    }
  };

  void load();
  const id = setInterval(load, PROBE_WINDOW_MS);
  document.addEventListener('visibilitychange', load);
  return () => {
    document.removeEventListener('visibilitychange', load);
    clearInterval(id);
    clearTimeout(expiry);
    clearTimeout(watchdog);
    request?.abort();
    request = null;
  };
}
