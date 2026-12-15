import type { CachedResult } from '@/adapters/cache/types';
import { isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export type LpSource = Omit<CachedResult<unknown>, 'data' | 'ageSeconds'>;

export interface LpObservation {
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
  freshUntil: number;
}

// Pool lists, detail and OHLCV have a 60s TTL. Neither aggregation nor a
// successful read of an outer cache can restart a contributing input's clock.
export function lpObservation(sources: LpSource[]): LpObservation {
  const now = Date.now();
  const fetchedAt = Math.min(...sources.map(s => s.fetchedAt));
  const freshUntil = Math.min(...sources.map(s => Math.min(s.fetchedAt + 60_000, s.expiresAt ?? Infinity)));
  return {
    cached: sources.every(s => s.cached),
    stale: sources.some(s => s.stale !== false || !Number.isSafeInteger(s.fetchedAt) || s.fetchedAt > now) ||
      !Number.isSafeInteger(freshUntil) || now >= freshUntil,
    fetchedAt,
    freshUntil,
    ageSeconds: Math.max(0, Math.round((now - fetchedAt) / 1000)),
  };
}

export function readLpObservation<T extends LpObservation>(report: T, cache?: LpSource): T {
  const now = Date.now();
  return {
    ...report,
    cached: report.cached || Boolean(cache?.cached),
    stale: report.stale || Boolean(cache?.stale) || now < report.fetchedAt ||
      !Number.isSafeInteger(report.freshUntil) || now >= report.freshUntil,
    ageSeconds: Math.max(0, Math.round((now - report.fetchedAt) / 1000)),
  };
}

export function lpCacheHeaders(report: Pick<LpObservation, 'stale' | 'freshUntil'>) {
  const seconds = Math.min(30, Math.floor((report.freshUntil - Date.now()) / 1000));
  return { 'Cache-Control': !report.stale && seconds > 0
    ? `public, s-maxage=${seconds}, must-revalidate` : 'no-store' };
}

export function attestsLpMint(p: SolanaPoolSummary, mint: string) {
  return typeof p?.address === 'string' && isValidBase58(p.address) &&
    (p.baseMint === mint || p.quoteMint === mint) &&
    Number.isFinite(p.reserveUsd) && p.reserveUsd > 0 && Number.isFinite(p.volume24hUsd) && p.volume24hUsd >= 0;
}
