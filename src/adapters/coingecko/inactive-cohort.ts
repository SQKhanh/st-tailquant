import { sortAndCleanOhlcv } from '@/domain/shared/ohlcv';
import { DEAD_COHORT_SEED_MINTS } from '@/domain/shared/presets';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';
import { withTtlCache } from '../cache';
import { cgFetch, mapRawPool, type RawPool } from './client';

export async function getInactiveSolanaDirectory() {
  return withTtlCache('cg:inactive:solana:v1', 3_600_000, async () => {
    const raw = await cgFetch<
      Array<{ id: string; symbol: string; name: string; platforms?: Record<string, string> }>
    >('/coins/list?status=inactive&include_platform=true');

    const list = Array.isArray(raw) ? raw : [];
    const inactiveByMint: Record<string, { id: string; symbol: string; name: string }> = {};
    const sampleMints: Array<{ id: string; symbol: string; name: string; mint: string }> = [];

    for (const c of list) {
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
      totalInactiveGlobal: list.length,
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
  const key = `tokohlcv:${mint}:${timeframe}:${safeAgg}:${safeLimit}:${includeInactiveSource ? '1' : '0'}`;
  return withTtlCache(key, 90_000, async () => {
    const res = await cgFetch<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/ohlcv/${encodeURIComponent(timeframe)}?aggregate=${safeAgg}&limit=${safeLimit}&include_inactive_source=${includeInactiveSource ? 'true' : 'false'}`,
      signal
    );
    const list = res.data?.attributes?.ohlcv_list || [];
    const bars: OhlcvBar[] = list.map((row) => ({
      timestamp: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5] || 0),
    }));
    return sortAndCleanOhlcv(bars);
  });
}

export async function getDeadSolanaCohort(
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 90
) {
  const safeAgg = Math.max(1, Math.round(aggregate));
  const safeLimit = Math.max(1, Math.round(limit));
  return withTtlCache(`deadcohort:v3:${timeframe}:${safeAgg}:${safeLimit}`, 120_000, async () => {
    const dirRes = await getInactiveSolanaDirectory().catch(() => ({
      data: {
        totalInactiveGlobal: 0,
        totalInactiveSolana: 0,
        inactiveByMint: {} as Record<string, { id: string; symbol: string; name: string }>,
        sampleMints: [] as Array<{ id: string; symbol: string; name: string; mint: string }>,
      },
    }));

    const inactiveDir = dirRes.data;
    const seedMints = new Set(DEAD_COHORT_SEED_MINTS.map((s) => s.mint));
    const dynamicCandidates = inactiveDir.sampleMints
      .filter((s) => !seedMints.has(s.mint))
      .slice(0, 2)
      .map((s) => ({
        mint: s.mint,
        symbol: s.symbol,
        name: `${s.name} (CG Delisted)`,
        cohortStatus: 'DEAD_DELISTED' as const,
      }));

    const candidates = [...DEAD_COHORT_SEED_MINTS, ...dynamicCandidates];
    const settled = await Promise.allSettled(
      candidates.map(async (cand) => {
        const barsRes = await getTokenOhlcv(cand.mint, timeframe, safeAgg, safeLimit, true);
        if (barsRes.data.length < 6) return null;

        const poolsRes = await cgFetch<{ data: RawPool[] }>(
          `/onchain/networks/solana/tokens/${encodeURIComponent(cand.mint)}/pools?include_inactive_source=true&page=1`
        ).catch(() => ({ data: [] as RawPool[] }));
        const rawTop = poolsRes.data?.[0];
        const mapped = rawTop ? mapRawPool(rawTop, 'delisted_dead') : null;
        const isListedInactive =
          Boolean(inactiveDir.inactiveByMint[cand.mint]);

        if (!mapped || mapped.baseMint !== cand.mint || !(mapped.reserveUsd > 0)) {
          throw new Error('Missing matching pool liquidity');
        }
        const pool: SolanaPoolSummary = {
          ...mapped, category: 'delisted_dead', isInactiveSource: true,
          cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
        };
        return { pool, bars: barsRes.data, stale: barsRes.stale, fetchedAt: barsRes.fetchedAt };
      })
    );

    const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
    const fetchFailures: string[] = [];
    const skippedShortHistoryPools: string[] = [];
    let stale = 'stale' in dirRes && dirRes.stale;
    let oldestBars = Date.now();
    settled.forEach((r, i) => {
      if (r.status === 'rejected') fetchFailures.push(candidates[i].mint);
      else if (!r.value) skippedShortHistoryPools.push(candidates[i].mint);
      else {
        entries.push({ pool: r.value.pool, bars: r.value.bars });
        stale ||= r.value.stale;
        oldestBars = Math.min(oldestBars, r.value.fetchedAt);
      }
    });

    return {
      totalInactiveGlobal: inactiveDir.totalInactiveGlobal,
      totalInactiveSolana: inactiveDir.totalInactiveSolana,
      entries, fetchFailures, skippedShortHistoryPools, stale, oldestBars,
      directoryUnavailable: !('stale' in dirRes),
    };
  });
}
