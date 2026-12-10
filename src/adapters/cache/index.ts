import { MemoryLruCacheStore, MemoryRateLimiter } from './memory-lru';
import type { CachedResult, CacheStore, RateLimiter } from './types';
import { getUpstashConfig, UpstashRateLimiter, UpstashRedisCacheStore } from './upstash-redis';

const STALE_FALLBACK_WINDOW_MS = 15 * 60_000;
const inflight = new Map<string, Promise<unknown>>();
const memoryStore = new MemoryLruCacheStore(1_000);
const memoryLimiter = new MemoryRateLimiter();

let activeStore: CacheStore | null = null;
let activeLimiter: RateLimiter | null = null;

export function getCacheStore(): CacheStore {
  if (!activeStore) {
    const upstash = getUpstashConfig();
    activeStore = upstash ? new UpstashRedisCacheStore(upstash, memoryStore) : memoryStore;
  }
  return activeStore;
}

export function getRateLimiter(): RateLimiter {
  if (!activeLimiter) {
    const upstash = getUpstashConfig();
    activeLimiter = upstash ? new UpstashRateLimiter(upstash, memoryLimiter) : memoryLimiter;
  }
  return activeLimiter;
}

export function buildPublicCacheHeaders(sMaxAge = 30, swr = 120): Record<string, string> {
  return {
    'Cache-Control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`,
  };
}

export async function withTtlCache<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  options?: { shouldCache?: (value: T) => boolean }
): Promise<CachedResult<T>> {
  const store = getCacheStore();
  const now = Date.now();
  const existing = await store.get<T>(key);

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
    return { data, cached: true, stale: false, fetchedAt: Date.now(), ageSeconds: 0 };
  }

  const promise = fetcher()
    .then(async (value) => {
      if (!options?.shouldCache || options.shouldCache(value)) {
        const ts = Date.now();
        await store.set(
          key,
          { value, fetchedAt: ts, expiresAt: ts + ttlMs },
          Math.max(ttlMs, STALE_FALLBACK_WINDOW_MS)
        );
      }
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);

  try {
    const data = await promise;
    return { data, cached: false, stale: false, fetchedAt: Date.now(), ageSeconds: 0 };
  } catch (err) {
    if (existing && now - existing.fetchedAt < STALE_FALLBACK_WINDOW_MS) {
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

export type { CachedResult, CacheEntry, CacheStore, RateLimitDecision, RateLimiter } from './types';
