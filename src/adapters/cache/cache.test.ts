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
});
