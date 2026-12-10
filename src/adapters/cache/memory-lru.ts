import type { CacheEntry, CacheStore, RateLimitDecision, RateLimiter } from './types';

const MAX_RATE_LIMIT_BUCKETS = 2_000;

export class MemoryLruCacheStore implements CacheStore {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxKeys: number;

  constructor(maxKeys = 1_000) {
    this.maxKeys = Math.max(50, maxKeys);
  }

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const existing = this.store.get(key) as CacheEntry<T> | undefined;
    if (!existing) return null;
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

interface RateBucketRecord {
  timestamps: number[];
  limit: number;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly namespaces = new Map<string, Map<string, RateBucketRecord>>();
  private readonly maxBuckets: number;

  constructor(maxBuckets = MAX_RATE_LIMIT_BUCKETS) {
    this.maxBuckets = Math.max(20, maxBuckets);
  }

  private getNamespaceMap(clientKey: string): Map<string, RateBucketRecord> {
    const sepIdx = clientKey.indexOf(':');
    const ns = sepIdx > 0 ? clientKey.slice(0, sepIdx) : 'default';
    let nsMap = this.namespaces.get(ns);
    if (!nsMap) {
      if (this.namespaces.size >= 64) {
        const oldestNs = this.namespaces.keys().next().value;
        if (oldestNs !== undefined) this.namespaces.delete(oldestNs);
      }
      nsMap = new Map<string, RateBucketRecord>();
      this.namespaces.set(ns, nsMap);
    }
    return nsMap;
  }

  private pruneExpiredAndEvict(nsMap: Map<string, RateBucketRecord>, cutoff: number) {
    for (const [key, rec] of nsMap.entries()) {
      const latest = rec.timestamps[rec.timestamps.length - 1] ?? 0;
      if (latest <= cutoff) nsMap.delete(key);
    }
    if (nsMap.size < this.maxBuckets) return;

    // Evict ONLY unblocked (below limit) oldest entries; NEVER evict active 429-blocked offenders
    for (const [key, rec] of nsMap.entries()) {
      if (nsMap.size < this.maxBuckets) break;
      if (rec.timestamps.length < rec.limit) {
        nsMap.delete(key);
      }
    }
  }

  async check(
    clientKey: string,
    maxRequests = 120,
    windowMs = 60_000
  ): Promise<RateLimitDecision> {
    const nowMs = Date.now();
    const cutoff = nowMs - windowMs;
    const nsMap = this.getNamespaceMap(clientKey);
    const prev = nsMap.get(clientKey);
    const existing = (prev?.timestamps || []).filter((ts) => ts > cutoff);

    if (!prev && nsMap.size >= this.maxBuckets) {
      this.pruneExpiredAndEvict(nsMap, cutoff);
    }

    nsMap.delete(clientKey);
    if (existing.length >= maxRequests) {
      const oldest = existing[0] ?? nowMs;
      nsMap.set(clientKey, { timestamps: existing, limit: maxRequests });
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
        remaining: 0,
        resetEpochSeconds: Math.ceil((oldest + windowMs) / 1000),
      };
    }

    existing.push(nowMs);
    nsMap.set(clientKey, { timestamps: existing, limit: maxRequests });
    const oldestActive = existing[0] ?? nowMs;
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, maxRequests - existing.length),
      resetEpochSeconds: Math.ceil((oldestActive + windowMs) / 1000),
    };
  }

  bucketCount(namespacePrefix?: string): number {
    if (namespacePrefix) {
      return this.namespaces.get(namespacePrefix)?.size ?? 0;
    }
    let total = 0;
    for (const nsMap of this.namespaces.values()) {
      total += nsMap.size;
    }
    return total;
  }
}
