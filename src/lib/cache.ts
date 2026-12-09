interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export interface CachedResult<T> {
  data: T;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function withTtlCache<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<CachedResult<T>> {
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;

  if (existing && existing.expiresAt > now) {
    return {
      data: existing.value,
      cached: true,
      stale: false,
      fetchedAt: existing.fetchedAt,
      ageSeconds: Math.round((now - existing.fetchedAt) / 1000),
    };
  }

  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) {
    const data = await running;
    return {
      data,
      cached: true,
      stale: false,
      fetchedAt: Date.now(),
      ageSeconds: 0,
    };
  }

  const promise = fetcher()
    .then((value) => {
      const ts = Date.now();
      store.set(key, {
        value,
        fetchedAt: ts,
        expiresAt: ts + ttlMs,
      });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);

  try {
    const data = await promise;
    return {
      data,
      cached: false,
      stale: false,
      fetchedAt: Date.now(),
      ageSeconds: 0,
    };
  } catch (err) {
    // Graceful stale-while-error fallback up to 15 minutes
    if (existing && now - existing.fetchedAt < 15 * 60_000) {
      return {
        data: existing.value,
        cached: true,
        stale: true,
        fetchedAt: existing.fetchedAt,
        ageSeconds: Math.round((now - existing.fetchedAt) / 1000),
      };
    }
    throw err;
  }
}
