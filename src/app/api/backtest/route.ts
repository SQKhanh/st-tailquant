import { NextRequest, NextResponse } from 'next/server';
import { compareAllStrategies, runBacktest, runBasketBacktest } from '@/lib/backtest';
import {
  getDeadSolanaCohort,
  getPoolDetails,
  getPoolOhlcv,
  getSolanaPoolsDiscovery,
} from '@/lib/coingecko';
import { PRESET_POOLS } from '@/lib/presets';
import {
  checkRateLimit,
  clampNumber,
  getClientIpKey,
  isValidBase58,
  sanitizeErrorMessage,
} from '@/lib/security';
import type { BacktestStrategyId, OhlcvBar, SolanaPoolSummary } from '@/lib/types';

function parseStrategy(val: string | null): BacktestStrategyId {
  if (val === 'zscore_reversion' || val === 'volume_regime') return val;
  return 'ema_breakout';
}

export async function GET(req: NextRequest) {
  try {
    const rl = checkRateLimit(`bt:${getClientIpKey(req)}`, 120, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const sp = req.nextUrl.searchParams;
    const mode = sp.get('mode') === 'basket' ? 'basket' : 'single';
    const rawPool = sp.get('pool')?.trim() || PRESET_POOLS[0].address;
    if (mode === 'single' && !isValidBase58(rawPool)) {
      return NextResponse.json({ error: 'Invalid base58 pool address' }, { status: 400 });
    }
    const rawCustomPools = (sp.get('customPools') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    for (const cp of rawCustomPools) {
      if (!isValidBase58(cp)) {
        return NextResponse.json({ error: `Invalid custom base58 pool address: ${cp}` }, { status: 400 });
      }
    }
    const customPoolAddresses = Array.from(new Set(rawCustomPools));
    const strategy = parseStrategy(sp.get('strategy'));
    const rawTf = sp.get('timeframe');
    const timeframe: 'day' | 'hour' | 'minute' =
      rawTf === 'day' || rawTf === 'hour' || rawTf === 'minute'
        ? rawTf
        : mode === 'basket'
          ? 'day'
          : 'hour';
    const aggregate = timeframe === 'minute' ? 15 : 1;
    const limit = timeframe === 'day' ? 90 : timeframe === 'minute' ? 96 : 168;
    const timeframeSeconds =
      timeframe === 'day' ? 86400 : timeframe === 'minute' ? 900 : 3600;
    const timeframeLabel =
      timeframe === 'day' ? '1d (90d)' : timeframe === 'minute' ? '15m (24h)' : '1h (7d)';

    const capitalUsd = clampNumber(sp.get('capitalUsd'), 100, 10_000_000, 10_000);
    const positionPct = clampNumber(sp.get('positionPct'), 5, 100, 50);
    const feeBps = clampNumber(sp.get('feeBps'), 0, 500, 25);
    const stopLossPct = clampNumber(sp.get('stopLossPct'), 1, 80, 8);
    const slippageMultiplier = clampNumber(sp.get('stressMultiplier'), 1, 5, 1);

    if (mode === 'basket') {
      const [discovery, deadCohortRes] = await Promise.all([
        getSolanaPoolsDiscovery(),
        getDeadSolanaCohort(timeframe, aggregate, limit).catch(() => ({
          data: { totalInactiveGlobal: 0, totalInactiveSolana: 0, entries: [] },
        })),
      ]);

      // Construct Unbiased Cohort: Custom Injected Pools (if any) + 4 healthy bluechips/trending + 4 delisted/collapsed
      const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
      const seen = new Set<string>();
      const skippedCustomPools: string[] = [];

      if (customPoolAddresses.length > 0) {
        const customSettled = await Promise.allSettled(
          customPoolAddresses.map(async (addr) => {
            const [detailRes, primaryOhlcv] = await Promise.all([
              getPoolDetails(addr),
              getPoolOhlcv(addr, timeframe, aggregate, limit),
            ]);
            const barsRes =
              primaryOhlcv.data.length >= 12
                ? primaryOhlcv
                : await getPoolOhlcv(addr, 'minute', 5, 144);
            return {
              pool: { ...detailRes.data, isCustomInjected: true } as SolanaPoolSummary,
              bars: barsRes.data,
            };
          })
        );
        for (let i = 0; i < customPoolAddresses.length; i++) {
          const addr = customPoolAddresses[i];
          const res = customSettled[i];
          if (res.status === 'fulfilled' && res.value.bars.length >= 6) {
            seen.add(res.value.pool.address);
            entries.push({ pool: res.value.pool, bars: res.value.bars });
          } else {
            skippedCustomPools.push(addr);
          }
        }
      }

      const liveCandidates: Array<{ pool: SolanaPoolSummary; targetBucket: string }> = [];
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

      pushUnique(discovery.data.bluechips, 4, 'bluechip');
      pushUnique(discovery.data.trending, 2, 'trending');

      const ohlcvSettled = await Promise.allSettled(
        liveCandidates.map(async (c) => {
          const primary = await getPoolOhlcv(c.pool.address, timeframe, aggregate, limit);
          if (primary.data.length >= 12) return primary;
          return getPoolOhlcv(c.pool.address, 'minute', 5, 144);
        })
      );

      const bucketCount: Record<string, number> = { bluechip: 0, trending: 0 };
      const maxPerBucket: Record<string, number> = { bluechip: 3, trending: 1 };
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

      // Append verified dead/delisted & drawdown-collapsed tokens (up to 4) via include_inactive_source=true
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
        customPools: customPoolAddresses,
        skippedCustomPools,
        basket,
        provenance: {
          source: 'CoinGecko Analyst API (Live + Dead/Inactive Historical Source)',
          endpoints: [
            `/coins/list?status=inactive&include_platform=true (${deadCohortRes.data.totalInactiveSolana.toLocaleString()} Solana delisted coins)`,
            `/onchain/networks/solana/tokens/{mint}/ohlcv/${timeframe}?include_inactive_source=true`,
            `/onchain/networks/solana/trending_pools`,
            `/onchain/networks/solana/pools/{pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`,
          ],
          poolsTested: entries.length,
          cached: discovery.cached,
          ageSeconds: discovery.ageSeconds,
          fetchedAtMs: Date.now(),
        },
      });
    }

    const [poolRes, ohlcvRes] = await Promise.all([
      getPoolDetails(rawPool),
      getPoolOhlcv(rawPool, timeframe, aggregate, limit),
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
          `/onchain/networks/solana/pools/${rawPool}`,
          `/onchain/networks/solana/pools/${rawPool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`,
        ],
        barCount: bars.length,
        cached: ohlcvRes.cached,
        stale: ohlcvRes.stale,
        ageSeconds: ohlcvRes.ageSeconds,
        fetchedAtMs: Date.now(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, 'Backtest execution failed') },
      { status: 500 }
    );
  }
}
