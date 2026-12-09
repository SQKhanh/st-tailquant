import { NextRequest, NextResponse } from 'next/server';
import { runBacktest, runBasketBacktest } from '@/lib/backtest';
import {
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
    const timeframe = sp.get('timeframe') === 'minute' ? 'minute' : 'hour';
    const aggregate = timeframe === 'minute' ? 15 : 1;
    const limit = timeframe === 'minute' ? 96 : 168;
    const timeframeSeconds = timeframe === 'minute' ? 900 : 3600;

    const capitalUsd = Math.min(10_000_000, Math.max(100, Number(sp.get('capitalUsd') || 10_000)));
    const positionPct = Math.min(100, Math.max(5, Number(sp.get('positionPct') || 50)));
    const feeBps = Math.min(500, Math.max(0, Number(sp.get('feeBps') || 25)));
    const stopLossPct = Math.min(80, Math.max(1, Number(sp.get('stopLossPct') || 8)));

    if (mode === 'basket') {
      const discovery = await getSolanaPoolsDiscovery();
      // Mix 2 bluechips + 2 trending + 2 newly launched long-tail pools (survivorship-bias-free!)
      const candidates: Array<{ pool: SolanaPoolSummary; targetBucket: string }> = [];
      const seen = new Set<string>();
      const pushUnique = (list: SolanaPoolSummary[], maxCount: number, targetBucket: string) => {
        let added = 0;
        for (const p of list) {
          if (added >= maxCount) break;
          if (!seen.has(p.address) && p.reserveUsd >= 500) {
            seen.add(p.address);
            candidates.push({ pool: p, targetBucket });
            added++;
          }
        }
      };

      pushUnique(discovery.data.bluechips, 2, 'bluechip');
      pushUnique(discovery.data.trending, 3, 'trending');
      pushUnique(discovery.data.microLongTail, 5, 'new_longtail');
      pushUnique(discovery.data.newPools, 3, 'new_longtail');

      const ohlcvSettled = await Promise.allSettled(
        candidates.map(async (c) => {
          const primary = await getPoolOhlcv(c.pool.address, timeframe, aggregate, limit);
          if (primary.data.length >= 12) return primary;
          // Brand-new pools (<12h old) fallback to 5-minute OHLCV so newly launched long-tail pools are never dropped!
          return getPoolOhlcv(c.pool.address, 'minute', 5, 144);
        })
      );

      const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
      const bucketCount: Record<string, number> = { bluechip: 0, trending: 0, new_longtail: 0 };
      for (let i = 0; i < candidates.length; i++) {
        const res = ohlcvSettled[i];
        const bucket = candidates[i].targetBucket;
        if (
          bucketCount[bucket] < 2 &&
          res.status === 'fulfilled' &&
          res.value.data.length >= 8
        ) {
          entries.push({ pool: candidates[i].pool, bars: res.value.data });
          bucketCount[bucket] += 1;
        }
      }

      const basket = runBasketBacktest(entries, {
        strategy,
        capitalUsd,
        positionPct,
        feeBps,
        stopLossPct,
        timeframeSeconds,
      });

      return NextResponse.json({
        mode: 'basket',
        timeframe: timeframe === 'minute' ? '15m (24h)' : '1h (7d)',
        basket,
        provenance: {
          source: 'CoinGecko Analyst API',
          endpoints: [
            `/onchain/networks/solana/trending_pools`,
            `/onchain/networks/solana/new_pools`,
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
    });

    return NextResponse.json({
      mode: 'single',
      timeframe: timeframe === 'minute' ? '15m (24h)' : '1h (7d)',
      pool: poolInfo,
      result,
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
