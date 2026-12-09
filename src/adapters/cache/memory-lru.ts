import type { CacheEntry, CacheStore, RateLimitDecision, RateLimiter } from './types';

export class MemoryLruCacheStore implements CacheStore {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxKeys: number;

  constructor(maxKeys = 1_000) {
    this.maxKeys = Math.max(50, maxKeys);
  }

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const existing = this.store.get(key) as CacheEntry<T> | undefined;
    if (!existing) return null;
    // Refresh LRU order on read
    this.store.delete(key);
    this.store.set(key, existing);
    return existing;
  }

  async set<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    this.store.set(key, entry);
    while (this.store.size > this.maxKeys) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  size(): number {
    return this.store.size;
  }
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, number[]>();

  async check(
    clientKey: string,
    maxRequests = 120,
    windowMs = 60_000
  ): Promise<RateLimitDecision> {
    const nowMs = Date.now();
    if (this.buckets.size > 2_000) {
      this.buckets.clear();
    }
    const cutoff = nowMs - windowMs;
    const existing = (this.buckets.get(clientKey) || []).filter((ts) => ts > cutoff);
    if (existing.length >= maxRequests) {
      const oldest = existing[0] ?? nowMs;
      this.buckets.set(clientKey, existing);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
        remaining: 0,
      };
    }
    existing.push(nowMs);
    this.buckets.set(clientKey, existing);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, maxRequests - existing.length),
    };
  }
}
