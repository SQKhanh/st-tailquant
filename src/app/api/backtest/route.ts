import { NextRequest, NextResponse } from 'next/server';
import { compareAllStrategies, runBacktest, runBasketBacktest } from '@/lib/backtest';
import {
  getDeadSolanaCohort,
  getPoolDetails,
  getPoolOhlcv,
  getSolanaPoolsDiscovery,
} from '@/lib/coingecko';
import { PRESET_POOLS } from '@/lib/presets';
import type { BacktestStrategyId, OhlcvBar, SolanaPoolSummary } from '@/lib/types';

function parseStrategy(val: string | null): BacktestStrategyId {
  if (val === 'zscore_reversion' || val === 'volume_regime') return val;
  return 'ema_breakout';
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const mode = sp.get('mode') === 'basket' ? 'basket' : 'single';
    const pool = sp.get('pool') || PRESET_POOLS[0].address;
    const strategy = parseStrategy(sp.get('strategy'));
    const rawTf = sp.get('timeframe');
    const timeframe: 'day' | 'hour' | 'minute' =
      rawTf === 'day' ? 'day' : rawTf === 'minute' ? 'minute' : 'hour';
    const aggregate = timeframe === 'minute' ? 15 : 1;
    const limit = timeframe === 'day' ? 90 : timeframe === 'minute' ? 96 : 168;
    const timeframeSeconds =
      timeframe === 'day' ? 86400 : timeframe === 'minute' ? 900 : 3600;
    const timeframeLabel =
      timeframe === 'day' ? '1d (90d)' : timeframe === 'minute' ? '15m (24h)' : '1h (7d)';

    const capitalUsd = Math.min(10_000_000, Math.max(100, Number(sp.get('capitalUsd') || 10_000)));
    const positionPct = Math.min(100, Math.max(5, Number(sp.get('positionPct') || 50)));
    const feeBps = Math.min(500, Math.max(0, Number(sp.get('feeBps') || 25)));
    const stopLossPct = Math.min(80, Math.max(1, Number(sp.get('stopLossPct') || 8)));
    const slippageMultiplier = Math.min(5, Math.max(1, Number(sp.get('stressMultiplier') || 1)));

    if (mode === 'basket') {
      const [discovery, deadCohortRes] = await Promise.all([
        getSolanaPoolsDiscovery(),
        getDeadSolanaCohort(timeframe, aggregate, limit).catch(() => ({
          data: { totalInactiveGlobal: 0, totalInactiveSolana: 0, entries: [] },
        })),
      ]);

      // Build an 8-asset Survivorship-Bias-Free Cohort:
      // 3 healthy surviving blue-chips + 2 live trending/micro pools + up to 4 dead/delisted/collapsed CoinGecko inactive-source assets
      const liveCandidates: Array<{ pool: SolanaPoolSummary; targetBucket: string }> = [];
      const seen = new Set<string>();
      const pushUnique = (list: SolanaPoolSummary[], maxCount: number, targetBucket: string) => {
        let added = 0;
        for (const p of list) {
          if (added >= maxCount) break;
          if (!seen.has(p.address) && p.reserveUsd >= 500) {
            seen.add(p.address);
            liveCandidates.push({
              pool: { ...p, cohortStatus: p.category === 'bluechip' ? 'SURVIVOR' : undefined },
              targetBucket,
            });
            added++;
          }
        }
      };

      pushUnique(discovery.data.bluechips, 3, 'bluechip');
      pushUnique(discovery.data.trending, 2, 'trending');
      pushUnique(discovery.data.newPools, 1, 'new_longtail');

      const ohlcvSettled = await Promise.allSettled(
        liveCandidates.map(async (c) => {
          const primary = await getPoolOhlcv(c.pool.address, timeframe, aggregate, limit);
          if (primary.data.length >= 12) return primary;
          return getPoolOhlcv(c.pool.address, 'minute', 5, 144);
        })
      );

      const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
      const bucketCount: Record<string, number> = { bluechip: 0, trending: 0, new_longtail: 0 };
      const maxPerBucket: Record<string, number> = { bluechip: 3, trending: 1, new_longtail: 1 };
      for (let i = 0; i < liveCandidates.length; i++) {
        const res = ohlcvSettled[i];
        const bucket = liveCandidates[i].targetBucket;
        if (
          bucketCount[bucket] < (maxPerBucket[bucket] ?? 1) &&
          res.status === 'fulfilled' &&
          res.value.data.length >= 8
        ) {
          entries.push({ pool: liveCandidates[i].pool, bars: res.value.data });
          bucketCount[bucket] += 1;
        }
      }

      // Append verified dead/delisted & collapsed tokens (up to 4) with include_inactive_source=true
      let deadAdded = 0;
      for (const deadEntry of deadCohortRes.data.entries) {
        if (deadAdded >= 4) break;
        if (!seen.has(deadEntry.pool.address)) {
          seen.add(deadEntry.pool.address);
          entries.push(deadEntry);
          deadAdded += 1;
        }
      }

      const basket = runBasketBacktest(
        entries,
        {
          strategy,
          capitalUsd,
          positionPct,
          feeBps,
          stopLossPct,
          timeframeSeconds,
          slippageMultiplier,
        },
        { totalInactiveSolanaTracked: deadCohortRes.data.totalInactiveSolana }
      );

      return NextResponse.json({
        mode: 'basket',
        timeframe: timeframeLabel,
        basket,
        provenance: {
          source: 'CoinGecko Analyst API (Live + Dead/Inactive Historical Source)',
          endpoints: [
            `/coins/list?status=inactive&include_platform=true (${deadCohortRes.data.totalInactiveSolana.toLocaleString()} Solana delisted coins)`,
            `/onchain/networks/solana/tokens/{mint}/ohlcv/{timeframe}?include_inactive_source=true`,
            `/onchain/networks/solana/trending_pools`,
            `/onchain/networks/solana/pools/{pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`,
          ],
          poolsTested: entries.length,
          cached: discovery.cached,
          ageSeconds: discovery.ageSeconds,
        },
      });
    }

    const [poolRes, ohlcvRes] = await Promise.all([
      getPoolDetails(pool),
      getPoolOhlcv(pool, timeframe, aggregate, limit),
    ]);

    const poolInfo = poolRes.data;
    const bars = ohlcvRes.data;

    const effectiveFeeBps =
      sp.has('feeBps') && Number.isFinite(Number(sp.get('feeBps')))
        ? feeBps
        : poolInfo.feeTierBps;

    const result = runBacktest(poolInfo.address, poolInfo.name, bars, {
      strategy,
      capitalUsd,
      positionPct,
      feeBps: effectiveFeeBps,
      stopLossPct,
      poolReserveUsd: poolInfo.reserveUsd,
      timeframeSeconds,
      slippageMultiplier,
    });

    const benchmarks = compareAllStrategies(poolInfo.address, poolInfo.name, bars, {
      capitalUsd,
      positionPct,
      feeBps: effectiveFeeBps,
      stopLossPct,
      poolReserveUsd: poolInfo.reserveUsd,
      timeframeSeconds,
      slippageMultiplier,
    });

    return NextResponse.json({
      mode: 'single',
      timeframe: timeframeLabel,
      pool: poolInfo,
      result,
      benchmarks,
      provenance: {
        source: 'CoinGecko Analyst API',
        endpoints: [
          `/onchain/networks/solana/pools/${pool}`,
          `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`,
        ],
        barCount: bars.length,
        cached: ohlcvRes.cached,
        stale: ohlcvRes.stale,
        ageSeconds: ohlcvRes.ageSeconds,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Backtest execution error' },
      { status: 500 }
    );
  }
}
