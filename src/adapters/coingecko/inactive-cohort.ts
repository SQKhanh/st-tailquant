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
  return withTtlCache(`deadcohort:v1:${timeframe}:${safeAgg}:${safeLimit}`, 120_000, async () => {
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
        let barsRes = await getTokenOhlcv(cand.mint, timeframe, aggregate, limit, true).catch(
          () => ({ data: [] as OhlcvBar[] })
        );
        if (barsRes.data.length < 8 && timeframe !== 'day') {
          barsRes = await getTokenOhlcv(cand.mint, 'day', 1, 90, true).catch(() => ({
            data: [] as OhlcvBar[],
          }));
        }
        if (barsRes.data.length < 6) return null;

        const poolsRes = await cgFetch<{ data: RawPool[] }>(
          `/onchain/networks/solana/tokens/${encodeURIComponent(cand.mint)}/pools?include_inactive_source=true&page=1`
        ).catch(() => ({ data: [] as RawPool[] }));
        const rawTop = poolsRes.data?.[0];
        const mapped = rawTop ? mapRawPool(rawTop, 'delisted_dead') : null;
        const isListedInactive =
          Boolean(inactiveDir.inactiveByMint[cand.mint]) || cand.cohortStatus === 'DEAD_DELISTED';

        const pool: SolanaPoolSummary = mapped
          ? {
              ...mapped,
              name: mapped.name || `${cand.symbol} / SOL`,
              category: 'delisted_dead',
              cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
              isInactiveSource: true,
              feeTierBps: mapped.feeTierBps || 25,
            }
          : {
              address: cand.mint,
              name: `${cand.symbol} / SOL (Delisted)`,
              dex: 'solana-inactive',
              baseMint: cand.mint,
              quoteMint: 'So11111111111111111111111111111111111111112',
              baseSymbol: cand.symbol,
              quoteSymbol: 'SOL',
              basePriceUsd: barsRes.data[barsRes.data.length - 1]?.close ?? 0,
              quotePriceUsd: 1,
              reserveUsd: 1_500,
              volume24hUsd: 0,
              volume1hUsd: 0,
              priceChange24hPct: 0,
              priceChange1hPct: 0,
              buys24h: 0,
              sells24h: 0,
              poolCreatedAt: null,
              feeTierBps: 25,
              isAnomalyFlagged: false,
              category: 'delisted_dead',
              cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
              isInactiveSource: true,
            };

        return { pool, bars: barsRes.data };
      })
    );

    const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) entries.push(r.value);
    }

    return {
      totalInactiveGlobal: inactiveDir.totalInactiveGlobal,
      totalInactiveSolana: inactiveDir.totalInactiveSolana,
      entries,
    };
  });
}
