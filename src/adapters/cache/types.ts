export interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
}

export interface CachedResult<T> {
  data: T;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
  expiresAt?: number;
}

export interface CacheStore {
  get<T>(key: string): Promise<CacheEntry<T> | null>;
  set<T>(key: string, entry: CacheEntry<T>, maxPersistMs: number): Promise<void>;
  size?(): number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
  resetEpochSeconds: number;
}

export interface RateLimiter {
  check(clientKey: string, maxRequests: number, windowMs: number): Promise<RateLimitDecision>;
}
