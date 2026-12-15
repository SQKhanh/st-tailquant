import { decodeCandles } from './ohlcv';
import { DEAD_COHORT_SEED_MINTS } from '@/domain/shared/presets';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import { withTtlCache } from '../cache';
import { cgFetch, mapRawPool, type RawPool } from './client';

export async function getInactiveSolanaDirectory() {
  return withTtlCache('cg:inactive:solana:v2', 3_600_000, async () => {
    const raw = await cgFetch<
      Array<{ id: string; symbol: string; name: string; platforms?: Record<string, string> }>
    >('/coins/list?status=inactive&include_platform=true');

    if (!Array.isArray(raw)) throw new Error('Inactive directory unavailable');
    const inactiveByMint: Record<string, { id: string; symbol: string; name: string }> = {};
    const sampleMints: Array<{ id: string; symbol: string; name: string; mint: string }> = [];

    for (const c of raw) {
      const solMint = c.platforms?.solana?.trim();
      if (solMint) {
        const entry = {
          id: c.id,
          symbol: (c.symbol || c.id).toUpperCase(),
          name: c.name || c.symbol || c.id,
        };
        inactiveByMint[solMint] = entry;
        if (sampleMints.length < 25) sampleMints.push({ ...entry, mint: solMint });
      }
    }

    return {
      totalInactiveGlobal: raw.length,
      totalInactiveSolana: Object.keys(inactiveByMint).length,
      inactiveByMint,
      sampleMints,
    };
  });
}

export async function getTokenOhlcv(
  mint: string,
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 90,
  includeInactiveSource = true,
  signal?: AbortSignal
) {
  const safeAgg = Math.max(1, Math.round(aggregate));
  const safeLimit = Math.max(1, Math.round(limit));
  const key = `tokohlcv:v2:${mint}:${timeframe}:${safeAgg}:${safeLimit}:${includeInactiveSource ? '1' : '0'}`;
  return withTtlCache(key, 90_000, async () => {
    const res = await cgFetch<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/ohlcv/${encodeURIComponent(timeframe)}?aggregate=${safeAgg}&limit=${safeLimit}&include_inactive_source=${includeInactiveSource ? 'true' : 'false'}`,
      signal
    );
    return decodeCandles(res?.data?.attributes?.ohlcv_list);
  });
}

export async function getDeadSolanaCohort(
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 90,
  onCandidates?: (baseMints: ReadonlySet<string>) => void
) {
  const safeAgg = Math.max(1, Math.round(aggregate));
  const safeLimit = Math.max(1, Math.round(limit));
  const result = await withTtlCache(`deadcohort:v4:${timeframe}:${safeAgg}:${safeLimit}`, 120_000, async () => {
    const dirRes = await getInactiveSolanaDirectory().catch(() => ({
      data: {
        totalInactiveGlobal: 0,
        totalInactiveSolana: 0,
        inactiveByMint: {} as Record<string, { id: string; symbol: string; name: string }>,
        sampleMints: [] as Array<{ id: string; symbol: string; name: string; mint: string }>,
      },
    }));

    const inactiveDir = dirRes.data;
    const mints = new Set(DEAD_COHORT_SEED_MINTS.map(s => s.mint));
    const slots = mints.size + 2;
    for (const item of inactiveDir.sampleMints) {
      if (mints.size === slots) break;
      mints.add(item.mint);
    }
    const candidates = [...mints];
    onCandidates?.(mints);
    let stale = 'stale' in dirRes && dirRes.stale;
    let oldestBars = 'fetchedAt' in dirRes ? dirRes.fetchedAt : Date.now();
    let freshUntil = oldestBars + 3_600_000;

    const settled = await Promise.allSettled(
      candidates.map(async (mint) => {
        const barsRes = await getTokenOhlcv(mint, timeframe, safeAgg, safeLimit, true);
        // Short and unmatched histories still affect eligibility and coverage.
        stale ||= barsRes.stale;
        oldestBars = Math.min(oldestBars, barsRes.fetchedAt);
        freshUntil = Math.min(freshUntil, barsRes.fetchedAt + 90_000);
        if (barsRes.data.length < 6) return null;

        const poolsRes = await cgFetch<{ data: RawPool[] }>(
          `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?include_inactive_source=true&page=1`
        ).catch(() => ({ data: [] as RawPool[] }));
        const rawTop = poolsRes.data?.[0];
        const mapped = rawTop ? mapRawPool(rawTop, 'delisted_dead') : null;
        const isListedInactive =
          Boolean(inactiveDir.inactiveByMint[mint]);

        if (!mapped || mapped.baseMint !== mint || !(mapped.reserveUsd > 0)) {
          throw new Error('Missing matching pool liquidity');
        }
        const pool: SolanaPoolSummary = {
          ...mapped, category: 'delisted_dead', isInactiveSource: true,
          cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
        };
        return { pool, bars: barsRes.data };
      })
    );

    const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
    const fetchFailures: string[] = [];
    const skippedShortHistoryPools: string[] = [];
    settled.forEach((r, i) => {
      if (r.status === 'rejected') fetchFailures.push(candidates[i]);
      else if (!r.value) skippedShortHistoryPools.push(candidates[i]);
      else entries.push(r.value);
    });

    return {
      totalInactiveGlobal: inactiveDir.totalInactiveGlobal,
      totalInactiveSolana: inactiveDir.totalInactiveSolana,
      entries, fetchFailures, skippedShortHistoryPools, stale, oldestBars, freshUntil,
      directoryUnavailable: !('stale' in dirRes),
    };
  });
  // The cohort snapshot can outlive one of its inputs. Never renew the age
  // of an old series by wrapping it in the longer-lived aggregate cache.
  if (result.stale || result.data.stale || Date.now() >= result.data.freshUntil) {
    return { ...result, stale: true, data: { ...result.data, stale: true } };
  }
  return result;
}
