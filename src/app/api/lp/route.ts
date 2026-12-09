import { NextRequest, NextResponse } from 'next/server';
import { getPoolOhlcv, getTokenPools, getTokenTopHolders } from '@/lib/coingecko';
import {
  buildIlCurve,
  computeRealizedVolatility,
  evaluateLpPools,
} from '@/lib/lp-math';
import { PRESET_TOKENS } from '@/lib/presets';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const mint = sp.get('mint') || PRESET_TOKENS[0].mint;
    const capitalUsd = Math.min(10_000_000, Math.max(100, Number(sp.get('capitalUsd') || 10_000)));
    const horizonDays = Math.min(365, Math.max(1, Number(sp.get('horizonDays') || 30)));

    const lowerPct = Math.min(-1, Math.max(-90, Number(sp.get('lowerPct') || -15)));
    const upperPct = Math.min(400, Math.max(1, Number(sp.get('upperPct') || 20)));
    const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
    const upperRatio = 1 + upperPct / 100;

    const poolsRes = await getTokenPools(mint);
    const allPools = poolsRes.data;
    const cleanPools = allPools
      .filter((p) => !p.isAnomalyFlagged && p.reserveUsd > 100)
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd);
    const flaggedPools = allPools.filter((p) => p.isAnomalyFlagged);
    const orderedPools = cleanPools.length > 0 ? cleanPools : allPools;
    const poolsForTable = [...cleanPools.slice(0, 10), ...flaggedPools.slice(0, 2)];

    const requestedPool = sp.get('pool');
    const selectedPool =
      (requestedPool && orderedPools.find((p) => p.address === requestedPool)) ||
      orderedPools[0];

    if (!selectedPool) {
      return NextResponse.json({ error: 'No active DEX pools found for mint' }, { status: 404 });
    }

    const [ohlcvRes, topHoldersRes] = await Promise.all([
      getPoolOhlcv(selectedPool.address, 'hour', 1, 168),
      getTokenTopHolders(mint).catch(() => null),
    ]);
    const vol = computeRealizedVolatility(ohlcvRes.data);
    const activePools = poolsForTable.length > 0 ? poolsForTable : allPools.slice(0, 10);
    const evaluations = evaluateLpPools(
      activePools,
      vol.annualizedVol,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio
    );
    const ilCurve = buildIlCurve(lowerRatio, upperRatio);

    return NextResponse.json({
      mint,
      capitalUsd,
      horizonDays,
      range: {
        lowerPct,
        upperPct,
        lowerRatio,
        upperRatio,
      },
      referencePool: selectedPool,
      pools: activePools,
      volatility: {
        annualizedVol: vol.annualizedVol,
        annualizedVolPct: vol.annualizedVol * 100,
        dailyVolPct: vol.dailyVol * 100,
        ohlcvBars: vol.barCount,
      },
      whaleHolders: topHoldersRes?.data ?? null,
      evaluations,
      ilCurve,
      provenance: {
        source: 'CoinGecko Analyst API',
        endpoints: [
          `/onchain/networks/solana/tokens/${mint}/pools?sort=h24_volume_usd_liquidity_desc`,
          `/onchain/networks/solana/pools/${selectedPool.address}/ohlcv/hour?aggregate=1&limit=168`,
        ],
        cached: poolsRes.cached && ohlcvRes.cached,
        ageSeconds: Math.max(poolsRes.ageSeconds, ohlcvRes.ageSeconds),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'LP evaluation error' },
      { status: 500 }
    );
  }
}
