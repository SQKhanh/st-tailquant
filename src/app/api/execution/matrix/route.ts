import { NextRequest, NextResponse } from 'next/server';
import { withTtlCache } from '@/lib/cache';
import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
} from '@/lib/coingecko';
import { LADDER_CLIP_STEPS } from '@/lib/execution';
import {
  buildExecutionDepthMatrix,
  MATRIX_BENCHMARK_SYMBOLS,
  type ExecutionMatrixAssetInput,
} from '@/lib/execution-matrix';
import { auditJupiterSlippageCurve } from '@/lib/jupiter';
import { PRESET_TOKENS, SOL_MINT } from '@/lib/presets';
import { checkRateLimit, clampNumber, getClientIpKey, sanitizeErrorMessage } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    const rl = checkRateLimit(`execmatrix:${getClientIpKey(req)}`, 90, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const sp = req.nextUrl.searchParams;
    const rawSize = sp.get('sizeUsd');
    if (rawSize !== null && !Number.isFinite(Number(rawSize))) {
      return NextResponse.json({ error: 'Invalid sizeUsd numeric parameter' }, { status: 400 });
    }
    const orderSizeUsd = Math.round(clampNumber(rawSize, 1_000, 250_000, 25_000));
    const rawDir = sp.get('direction');
    if (rawDir !== null && rawDir !== 'buy' && rawDir !== 'sell') {
      return NextResponse.json({ error: 'Invalid direction (expected buy or sell)' }, { status: 400 });
    }
    const direction: 'buy' | 'sell' = rawDir === 'sell' ? 'sell' : 'buy';

    const cached = await withTtlCache(
      `exec_matrix:v1:${orderSizeUsd}:${direction}`,
      45_000,
      async () => {
        const assets = MATRIX_BENCHMARK_SYMBOLS.map((sym) =>
          PRESET_TOKENS.find((t) => t.symbol === sym)
        ).filter((t): t is NonNullable<typeof t> => Boolean(t));

        const mints = assets.map((a) => a.mint);
        const clipTiers = LADDER_CLIP_STEPS.map((c) => Math.max(100, Math.round(orderSizeUsd / c)));
        const quoteTiers = Array.from(new Set([100, ...clipTiers, orderSizeUsd])).sort(
          (a, b) => a - b
        );

        const [prices, freshSolRes, poolDetailsList, ohlcvHourList] = await Promise.all([
          getBatchSolanaTokenPrices(mints),
          getFreshSolSpotUsd().catch(() => null),
          Promise.all(assets.map((a) => getPoolDetails(a.defaultPool).catch(() => null))),
          Promise.all(
            assets.map((a) =>
              getPoolOhlcv(a.defaultPool, 'hour', 1, 168).catch(() => ({ data: [] }))
            )
          ),
        ]);

        const refPrices = assets.map((a, i) => {
          if (a.mint === SOL_MINT && freshSolRes?.data?.priceUsd) {
            return freshSolRes.data.priceUsd;
          }
          return prices[a.mint]?.priceUsd || poolDetailsList[i]?.data?.basePriceUsd || 1;
        });

        // Stagger Jupiter curve requests cleanly in two small waves to avoid 429 burst spikes
        const firstWave = await Promise.all(
          assets.slice(0, 3).map((a, idx) =>
            auditJupiterSlippageCurve({
              targetMint: a.mint,
              targetDecimals: a.decimals,
              referencePriceUsd: refPrices[idx],
              direction,
              orderTiersUsd: quoteTiers,
            })
          )
        );
        const secondWave = await Promise.all(
          assets.slice(3).map((a, idx) =>
            auditJupiterSlippageCurve({
              targetMint: a.mint,
              targetDecimals: a.decimals,
              referencePriceUsd: refPrices[idx + 3],
              direction,
              orderTiersUsd: quoteTiers,
            })
          )
        );
        const jupCurves = [...firstWave, ...secondWave];

        const matrixInputs: ExecutionMatrixAssetInput[] = assets.map((a, idx) => {
          const pool = poolDetailsList[idx]?.data;
          const jup = jupCurves[idx].data;
          return {
            symbol: a.symbol,
            name: a.name,
            mint: a.mint,
            poolAddress: a.defaultPool,
            badge: a.badge,
            isRwa: a.symbol === 'NVDAx' || /xstock/i.test(a.badge),
            reserveUsd: pool?.reserveUsd ?? 0,
            poolVolume24hUsd: pool?.volume24hUsd ?? 0,
            referencePriceUsd: refPrices[idx],
            crossVenueBasisBps: jup.crossVenueBasisBps,
            points: jup.points,
            barsHourly: ohlcvHourList[idx].data,
          };
        });

        return buildExecutionDepthMatrix(matrixInputs, orderSizeUsd, direction);
      }
    );

    return NextResponse.json({
      matrix: cached.data,
      provenance: {
        sources: [
          'CoinGecko Analyst API (/onchain/simple/token_price, /onchain/pools/{pool}, /ohlcv/hour?limit=168)',
          'Jupiter Quote API v1 (live concurrent 1x..25x clip depth curves)',
        ],
        cached: cached.cached,
        ageSeconds: cached.ageSeconds,
        fetchedAtMs: Date.now(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, 'Execution matrix computation failed') },
      { status: 500 }
    );
  }
}
