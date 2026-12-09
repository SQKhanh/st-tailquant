import { describe, expect, it } from 'vitest';
import { MemoryLruCacheStore, MemoryRateLimiter } from './memory-lru';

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
});
