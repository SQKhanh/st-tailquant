import { NextRequest, NextResponse } from 'next/server';
import { getPoolOhlcv, getTokenPools, getTokenTopHolders } from '@/lib/coingecko';
import {
  buildIlCurve,
  computeRealizedVolatility,
  evaluateLpPools,
} from '@/lib/lp-math';
import { PRESET_TOKENS } from '@/lib/presets';
import {
  checkRateLimit,
  clampNumber,
  getClientIpKey,
  isValidBase58,
  sanitizeErrorMessage,
} from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const rl = checkRateLimit(`lp:${getClientIpKey(req)}`, 120, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const sp = req.nextUrl.searchParams;
    const mint = sp.get('mint')?.trim() || PRESET_TOKENS[0].mint;
    if (!isValidBase58(mint)) {
      return NextResponse.json({ error: 'Invalid base58 mint address' }, { status: 400 });
    }
    const requestedPool = sp.get('pool')?.trim() || null;
    if (requestedPool && !isValidBase58(requestedPool)) {
      return NextResponse.json({ error: 'Invalid base58 pool address' }, { status: 400 });
    }

    const capitalUsd = clampNumber(sp.get('capitalUsd'), 100, 10_000_000, 10_000);
    const horizonDays = clampNumber(sp.get('horizonDays'), 1, 365, 30);
    const lowerPct = clampNumber(sp.get('lowerPct'), -90, -1, -15);
    const upperPct = clampNumber(sp.get('upperPct'), 1, 400, 20);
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
          `/onchain/networks/solana/pools/${selectedPool.address}/ohlcv/hour?limit=168`,
          `/onchain/networks/solana/tokens/${mint}/top_holders`,
        ],
        cached: poolsRes.cached,
        ageSeconds: poolsRes.ageSeconds,
        fetchedAtMs: Date.now(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, 'LP evaluation failed') },
      { status: 500 }
    );
  }
}
