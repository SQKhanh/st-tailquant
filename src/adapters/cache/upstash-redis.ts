import type { CacheEntry, CacheStore, RateLimitDecision, RateLimiter } from './types';

export interface UpstashConfig {
  url: string;
  token: string;
}

export function getUpstashConfig(): UpstashConfig | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

const circuitBreakerMap = new Map<string, { failures: number; openUntilMs: number }>();

export function resetUpstashCircuitBreaker(): void {
  circuitBreakerMap.clear();
}

async function upstashPipeline<T>(
  cfg: UpstashConfig,
  commands: Array<Array<string | number>>
): Promise<T[]> {
  const now = Date.now();
  const state = circuitBreakerMap.get(cfg.url) ?? { failures: 0, openUntilMs: 0 };
  if (state.openUntilMs > now) {
    throw new Error('Upstash circuit breaker open');
  }
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      signal: AbortSignal.timeout(500),
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
    const data = (await res.json()) as Array<{ result?: T; error?: string }>;
    const mapped = data.map((d) => {
      if (d.error) throw new Error(d.error);
      return d.result as T;
    });
    circuitBreakerMap.set(cfg.url, { failures: 0, openUntilMs: 0 });
    return mapped;
  } catch (err) {
    const nextFailures = state.failures + 1;
    circuitBreakerMap.set(cfg.url, {
      failures: nextFailures,
      openUntilMs: nextFailures >= 2 ? Date.now() + 15_000 : 0,
    });
    throw err;
  }
}

export class UpstashRedisCacheStore implements CacheStore {
  constructor(
    private readonly cfg: UpstashConfig,
    private readonly fallback: CacheStore
  ) {}

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const local = await this.fallback.get<T>(key);
    if (local && local.expiresAt > Date.now()) return local;
    try {
      const [raw] = await upstashPipeline<string | null>(this.cfg, [['GET', `tq:${key}`]]);
      if (!raw) return local;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (parsed && typeof parsed.expiresAt === 'number') {
        await this.fallback.set(key, parsed, 15 * 60_000);
        return parsed;
      }
      return local;
    } catch {
      return local;
    }
  }

  async set<T>(key: string, entry: CacheEntry<T>, maxPersistMs: number): Promise<void> {
    await this.fallback.set(key, entry, maxPersistMs);
    try {
      const px = Math.max(5_000, Math.round(maxPersistMs));
      await upstashPipeline(this.cfg, [['SET', `tq:${key}`, JSON.stringify(entry), 'PX', px]]);
    } catch {
      // Soft fail cleanly to L1 memory LRU
    }
  }
}

export class UpstashRateLimiter implements RateLimiter {
  constructor(
    private readonly cfg: UpstashConfig,
    private readonly fallback: RateLimiter
  ) {}

  async check(
    clientKey: string,
    maxRequests = 120,
    windowMs = 60_000
  ): Promise<RateLimitDecision> {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    const windowIdx = Math.floor(nowMs / windowMs);
    const bucketKey = `tq:rl:${clientKey}:${windowIdx}`;
    const resetEpochSeconds = Math.ceil(((windowIdx + 1) * windowMs) / 1000);
    try {
      const [count] = await upstashPipeline<number>(this.cfg, [
        ['INCR', bucketKey],
        ['EXPIRE', bucketKey, windowSec, 'NX'],
      ]);
      const allowed = count <= maxRequests;
      return {
        allowed,
        retryAfterSeconds: allowed ? 0 : Math.max(1, resetEpochSeconds - nowSec),
        remaining: Math.max(0, maxRequests - count),
        resetEpochSeconds,
      };
    } catch {
      return this.fallback.check(clientKey, maxRequests, windowMs);
    }
  }
}
