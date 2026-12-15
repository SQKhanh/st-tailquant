import { MemoryLruCacheStore, MemoryRateLimiter } from './memory-lru';
import type { CachedResult, CacheStore, RateLimiter } from './types';
import { getUpstashConfig, UpstashRateLimiter, UpstashRedisCacheStore } from './upstash-redis';

const STALE_FALLBACK_WINDOW_MS = 15 * 60_000;
const inflight = new Map<string, Promise<CachedResult<unknown>>>();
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

// Waiters share the underlying fetch/cache work, while an individual caller's
// AbortSignal rejects only that caller without cancelling the shared inflight load.
function raceCallerAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new Error('Request aborted by client'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('Request aborted by client'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export async function withTtlCache<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  options?: { shouldCache?: (value: T) => boolean; expiresAt?: (value: T) => number; signal?: AbortSignal }
): Promise<CachedResult<T>> {
  const signal = options?.signal;
  if (signal?.aborted) throw new Error('Request aborted by client');

  // Join the whole read/refresh decision, not just the provider call. A
  // fallback (including its age and stale flag) must be identical for waiters.
  const flight = ttlMs + ':' + key;
  const running = inflight.get(flight) as Promise<CachedResult<T>> | undefined;
  if (running) return raceCallerAbort(running.then((hit) => ({ ...hit, cached: true })), signal);

  const load = async (): Promise<CachedResult<T>> => {
    const store = getCacheStore();
    const entry = await store.get<T>(key);
    const readAt = Date.now();
    const valid = entry && Number.isFinite(entry.fetchedAt) && entry.fetchedAt <= readAt &&
      Number.isFinite(entry.expiresAt) && entry.expiresAt >= entry.fetchedAt;
    const observation = (data: T, fetchedAt: number, cached: boolean, stale: boolean, expiry = fetchedAt + ttlMs) => ({
      data, cached, stale, fetchedAt, expiresAt: Math.min(expiry, fetchedAt + ttlMs),
      ageSeconds: Math.round((Date.now() - fetchedAt) / 1000),
    });
    if (valid && entry.expiresAt > readAt && readAt - entry.fetchedAt < ttlMs) {
      return observation(entry.value, entry.fetchedAt, true, false, entry.expiresAt);
    }
    try {
      const value = await fetcher();
      const fetchedAt = Date.now();
      // An aggregate may shorten, never extend, its own TTL. The ordinary
      // path is unchanged for callers with no contributing source deadline.
      const cap = options?.expiresAt ? options.expiresAt(value) : fetchedAt + ttlMs;
      const expiresAt = Number.isFinite(cap) ? Math.min(fetchedAt + ttlMs, cap) : fetchedAt;
      if (expiresAt > fetchedAt && (!options?.shouldCache || options.shouldCache(value))) {
        await store.set(key, { value, fetchedAt, expiresAt }, Math.max(ttlMs, STALE_FALLBACK_WINDOW_MS));
      }
      return observation(value, fetchedAt, false, Date.now() >= expiresAt, expiresAt);
    } catch (err) {
      if (valid && Date.now() - entry.fetchedAt < STALE_FALLBACK_WINDOW_MS) {
        return observation(entry.value, entry.fetchedAt, true, true);
      }
      throw err;
    }
  };
  const result = load().finally(() => inflight.delete(flight));
  inflight.set(flight, result);
  return raceCallerAbort(result, signal);
}

export type { CachedResult, CacheEntry, CacheStore, RateLimitDecision, RateLimiter } from './types';
