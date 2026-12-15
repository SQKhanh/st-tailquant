import { describe, expect, it, vi } from 'vitest';
import { withTtlCache } from './index';
import { MemoryLruCacheStore, MemoryRateLimiter } from './memory-lru';
import {
  getUpstashConfig,
  resetUpstashCircuitBreaker,
  UpstashRateLimiter,
  UpstashRedisCacheStore,
} from './upstash-redis';

describe('CacheStore Bounded LRU & Distributed RateLimiter Contract', () => {
  it('evicts least-recently-used keys strictly at maxKeys capacity while refreshing accessed items', async () => {
    const cache = new MemoryLruCacheStore(50);
    const now = Date.now();
    for (let i = 0; i < 50; i++) {
      await cache.set(`k${i}`, { value: i, fetchedAt: now, expiresAt: now + 60_000 });
    }
    expect(cache.size()).toBe(50);

    // Access k0 to promote it to most-recently-used before adding k50
    const hit0 = await cache.get<number>('k0');
    expect(hit0?.value).toBe(0);

    await cache.set('k50', { value: 50, fetchedAt: now, expiresAt: now + 60_000 });
    expect(cache.size()).toBe(50);
    expect(await cache.get('k0')).not.toBeNull();
    expect(await cache.get('k1')).toBeNull(); // Oldest untouched entry evicted
  });

  it('enforces bounded window rate limits accurately in MemoryRateLimiter', async () => {
    const rl = new MemoryRateLimiter();
    expect((await rl.check('ip-a', 2, 60_000)).allowed).toBe(true);
    expect((await rl.check('ip-a', 2, 60_000)).allowed).toBe(true);
    const blocked = await rl.check('ip-a', 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('evicts oldest rate-limit buckets LRU-style without wiping active callers', async () => {
    const rl = new MemoryRateLimiter(20);
    for (let i = 0; i < 19; i++) {
      await rl.check(`old-${i}`, 2, 60_000);
    }
    const first = await rl.check('hot-caller', 2, 60_000);
    expect(first.remaining).toBe(1);

    // Exceed maxBuckets=20: evicts oldest (`old-0`), must NOT clear `hot-caller`
    await rl.check('new-1', 2, 60_000);
    await rl.check('new-2', 2, 60_000);

    const second = await rl.check('hot-caller', 2, 60_000);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    expect(second.resetEpochSeconds).toBeGreaterThanOrEqual(Math.floor(Date.now() / 1000));
    expect(rl.bucketCount()).toBeLessThanOrEqual(20);
  });

  it('isolates rate-limit buckets by route namespace and never evicts active 429-blocked IPs under flood', async () => {
    const rl = new MemoryRateLimiter(20);
    // Block attacker 10.77.0.1 on execution-matrix namespace (limit 2)
    expect((await rl.check('execution-matrix:10.77.0.1', 2, 60_000)).allowed).toBe(true);
    expect((await rl.check('execution-matrix:10.77.0.1', 2, 60_000)).allowed).toBe(true);
    const blocked = await rl.check('execution-matrix:10.77.0.1', 2, 60_000);
    expect(blocked.allowed).toBe(false);

    // Flood 2,050 dummy IPs into /api/health namespace + 30 unblocked dummy IPs into execution-matrix
    for (let i = 0; i < 2050; i++) {
      await rl.check(`health:198.51.${i >> 8}.${i & 255}`, 120, 60_000);
    }
    for (let j = 0; j < 30; j++) {
      await rl.check(`execution-matrix:192.0.2.${j}`, 5, 60_000);
    }

    const stillBlocked = await rl.check('execution-matrix:10.77.0.1', 2, 60_000);
    expect(stillBlocked.allowed).toBe(false);
    expect(stillBlocked.remaining).toBe(0);
    expect(rl.bucketCount('health')).toBeLessThanOrEqual(20);
    expect(rl.bucketCount('execution-matrix')).toBeLessThanOrEqual(20);
  });

  it('TQ-BLITZ-02: UpstashRedis trips 15s circuit breaker after 2 slow/500ms failures & uses dynamic retryAfterSeconds', async () => {
    resetUpstashCircuitBreaker();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      fetchCalls += 1;
      return new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error('late timeout')), 2000);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
        });
      });
    }) as typeof fetch;

    try {
      const store = new UpstashRedisCacheStore(
        { url: 'https://stall.upstash.local', token: 'tok' },
        new MemoryLruCacheStore(20)
      );
      const t0 = Date.now();
      await store.get('k1'); // failure 1 (~500ms)
      await store.get('k2'); // failure 2 (~500ms) -> opens 15s circuit breaker
      const tOpen = Date.now();
      expect(fetchCalls).toBe(2);
      expect(tOpen - t0).toBeLessThan(1_800);

      // Next 4 calls fail fast without touching fetch
      await store.get('k3');
      await store.get('k4');
      await store.set('k5', { value: 1, fetchedAt: 1, expiresAt: 9_999_999_999_999 }, 5000);
      expect(fetchCalls).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
      resetUpstashCircuitBreaker();
    }

    // UpstashRateLimiter dynamic retryAfterSeconds = max(1, resetEpochSeconds - nowSec) <= windowSec
    let rlCount = 0;
    globalThis.fetch = (async () => {
      rlCount += 1;
      return new Response(JSON.stringify([{ result: rlCount }, { result: 1 }]), { status: 200 });
    }) as typeof fetch;
    try {
      const rl = new UpstashRateLimiter(
        { url: 'https://ok.upstash.local', token: 'tok' },
        new MemoryRateLimiter(10)
      );
      await rl.check('ip:1', 1, 60_000);
      const blocked = await rl.check('ip:1', 1, 60_000);
      expect(blocked.allowed).toBe(false);
      const nowSec = Math.floor(Date.now() / 1000);
      expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(
        Math.max(1, blocked.resetEpochSeconds - nowSec + 1)
      );
    } finally {
      globalThis.fetch = origFetch;
      resetUpstashCircuitBreaker();
    }
  });

  it('activates UpstashRedisCacheStore & UpstashRateLimiter from Vercel native KV_REST_API_* env vars', async () => {
    const prevUpUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevUpTok = process.env.UPSTASH_REDIS_REST_TOKEN;
    const prevKvUrl = process.env.KV_REST_API_URL;
    const prevKvTok = process.env.KV_REST_API_TOKEN;
    const origFetch = globalThis.fetch;

    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.KV_REST_API_URL = 'https://kv-native.upstash.local/';
    process.env.KV_REST_API_TOKEN = 'kv_tok_123';

    try {
      expect(getUpstashConfig()).toEqual({
        url: 'https://kv-native.upstash.local',
        token: 'kv_tok_123',
      });

      vi.resetModules();
      const cacheIndex = await import('./index');
      const upstashMod = await import('./upstash-redis');
      const store = cacheIndex.getCacheStore();
      const limiter = cacheIndex.getRateLimiter();

      expect(store).toBeInstanceOf(upstashMod.UpstashRedisCacheStore);
      expect(limiter).toBeInstanceOf(upstashMod.UpstashRateLimiter);

      const seenUrls: string[] = [];
      globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
        seenUrls.push(String(url));
        const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
        expect(auth).toBe('Bearer kv_tok_123');
        return new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), { status: 200 });
      }) as typeof fetch;

      const decision = await limiter.check('kv-client', 5, 60_000);
      expect(decision.allowed).toBe(true);
      expect(seenUrls).toEqual(['https://kv-native.upstash.local/pipeline']);
    } finally {
      globalThis.fetch = origFetch;
      if (prevUpUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevUpUrl;
      if (prevUpTok === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevUpTok;
      if (prevKvUrl === undefined) delete process.env.KV_REST_API_URL;
      else process.env.KV_REST_API_URL = prevKvUrl;
      if (prevKvTok === undefined) delete process.env.KV_REST_API_TOKEN;
      else process.env.KV_REST_API_TOKEN = prevKvTok;
      vi.resetModules();
    }
  });

  it('[HIGH-01] isolates client AbortSignal from shared inflight upstream load & subsequent callers', async () => {
    let fetchCalls = 0;
    let release!: (val: string) => void;
    const key = `abort-isolation-${Date.now()}-${Math.random()}`;
    const fetcher = () => {
      fetchCalls += 1;
      return new Promise<string>((resolve) => {
        release = resolve;
      });
    };

    const ctrlA = new AbortController();
    const ctrlB = new AbortController();

    const pA = withTtlCache(key, 60_000, fetcher, { signal: ctrlA.signal });
    const pB = withTtlCache(key, 60_000, fetcher, { signal: ctrlB.signal });
    const pC = withTtlCache(key, 60_000, fetcher);

    ctrlA.abort();
    await expect(pA).rejects.toThrow('Request aborted by client');

    release('shared-live-value');
    await expect(pB).resolves.toMatchObject({ data: 'shared-live-value', stale: false });
    await expect(pC).resolves.toMatchObject({ data: 'shared-live-value', stale: false });
    expect(fetchCalls).toBe(1);

    const pD = await withTtlCache(key, 60_000, fetcher);
    expect(pD).toMatchObject({ data: 'shared-live-value', cached: true, stale: false });
    expect(fetchCalls).toBe(1);
  });
});
