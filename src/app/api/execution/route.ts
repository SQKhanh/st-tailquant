import { NextRequest, NextResponse } from 'next/server';
import {
  getBatchSolanaTokenPrices,
  getDerivativesTickers,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
  getPoolTrades,
  getTokenizedStocksBoard,
} from '@/lib/coingecko';
import { analyzeDerivativesDivergence } from '@/lib/derivatives';
import {
  analyzeTradeFlow,
  buildExitLadder,
  LADDER_CLIP_STEPS,
  recommendTwapSplits,
} from '@/lib/execution';
import { auditJupiterSlippageCurve } from '@/lib/jupiter';
import { PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/lib/presets';
import {
  checkRateLimit,
  clampNumber,
  getClientIpKey,
  isValidBase58,
  sanitizeErrorMessage,
} from '@/lib/security';
import { getTokenMintAuthorities } from '@/lib/solana';

export async function GET(req: NextRequest) {
  try {
    const rl = checkRateLimit(`exec:${getClientIpKey(req)}`, 120, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const sp = req.nextUrl.searchParams;
    const rawMint = sp.get('mint')?.trim() || SOL_MINT;
    if (!isValidBase58(rawMint)) {
      return NextResponse.json({ error: 'Invalid base58 mint parameter' }, { status: 400 });
    }
    const preset = PRESET_TOKENS.find((t) => t.mint === rawMint);
    const rawPool = sp.get('pool')?.trim() || preset?.defaultPool || 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
    if (!isValidBase58(rawPool)) {
      return NextResponse.json({ error: 'Invalid base58 pool parameter' }, { status: 400 });
    }
    const direction = sp.get('direction') === 'sell' ? 'sell' : 'buy';
    const effectiveMint = rawMint === USDC_MINT ? SOL_MINT : rawMint;

    const customParam = sp.get('customOrderUsd');
    const customOrderUsd = customParam ? clampNumber(customParam, 10, 500_000, 0) : 0;
    const hasCustomOrder = customOrderUsd >= 10;
    const chartTiersUsd = hasCustomOrder
      ? Array.from(new Set([100, 1000, 5000, 25000, Math.round(customOrderUsd)])).sort(
          (a, b) => a - b
        )
      : [100, 1000, 5000, 25000];

    const targetTwapUsd = hasCustomOrder ? Math.round(customOrderUsd) : 25_000;
    const perStepClipTiersUsd = LADDER_CLIP_STEPS.map((c) => Math.max(10, Math.round(targetTwapUsd / c)));
    const allOrderTiersUsd = Array.from(new Set([...chartTiersUsd, ...perStepClipTiersUsd])).sort(
      (a, b) => a - b
    );

    const [
      prices,
      freshSolRes,
      authInfo,
      poolRes,
      tradesRes,
      rwaRes,
      derivRes,
      ohlcvHourRes,
      ohlcvDayRes,
    ] = await Promise.all([
      getBatchSolanaTokenPrices([effectiveMint, SOL_MINT]),
      getFreshSolSpotUsd().catch(() => null),
      preset
        ? Promise.resolve({ decimals: preset.decimals, mintAuthorityActive: false, freezeAuthorityActive: false })
        : getTokenMintAuthorities(effectiveMint).catch(() => ({
            decimals: 6,
            mintAuthorityActive: null,
            freezeAuthorityActive: null,
          })),
      getPoolDetails(rawPool).catch(() => null),
      getPoolTrades(rawPool, 50).catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
      getTokenizedStocksBoard().catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
      getDerivativesTickers().catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
      getPoolOhlcv(rawPool, 'hour', 1, 720).catch(() => ({ data: [] })),
      getPoolOhlcv(rawPool, 'day', 1, 90).catch(() => ({ data: [] })),
    ]);

    const freshSolSpot = freshSolRes?.data?.priceUsd || prices[SOL_MINT]?.priceUsd || poolRes?.data?.basePriceUsd || 0;
    const refPrice =
      effectiveMint === SOL_MINT && freshSolRes?.data?.priceUsd
        ? freshSolRes.data.priceUsd
        : prices[effectiveMint]?.priceUsd || poolRes?.data?.basePriceUsd || 1;
    const referenceFetchedAtMs =
      effectiveMint === SOL_MINT && freshSolRes?.data?.updatedAtMs
        ? freshSolRes.data.updatedAtMs
        : Date.now();
    const referenceSource =
      effectiveMint === SOL_MINT && freshSolRes?.data?.source
        ? freshSolRes.data.source
        : 'coingecko:/onchain/pools+simple';

    const decimals = authInfo.decimals ?? 6;
    const baseSymbol =
      preset?.symbol || poolRes?.data?.baseSymbol || effectiveMint.slice(0, 6);

    const jupCurveRes = await auditJupiterSlippageCurve({
      targetMint: effectiveMint,
      targetDecimals: decimals,
      referencePriceUsd: refPrice,
      direction,
      orderTiersUsd: allOrderTiersUsd,
    });

    const allPoints = jupCurveRes.data.points;
    const chartTierSet = new Set(chartTiersUsd);
    const chartCurve = allPoints.filter((p) => chartTierSet.has(Math.round(p.orderUsd)));

    const twap = recommendTwapSplits(allPoints, targetTwapUsd, 25);
    const { rows: exitLadder, pacing: executionPacing } = buildExitLadder(
      allPoints,
      targetTwapUsd,
      twap.optimalSlices,
      {
        barsHourly: ohlcvHourRes.data,
        barsDaily: ohlcvDayRes.data,
        poolVolume24hUsd: poolRes?.data?.volume24hUsd ?? 0,
        direction,
      }
    );
    const tradeFlow = analyzeTradeFlow(tradesRes.data);
    let derivatives = analyzeDerivativesDivergence(derivRes.data, baseSymbol, refPrice);
    if (derivatives.venueCount === 0 && derivRes.data.length > 0) {
      derivatives = analyzeDerivativesDivergence(derivRes.data, 'SOL', freshSolSpot || refPrice, {
        requestedSymbol: baseSymbol,
        isSolanaBenchmark: true,
      });
    }

    return NextResponse.json({
      mint: effectiveMint,
      symbol: baseSymbol,
      poolAddress: rawPool,
      poolName: poolRes?.data?.name || 'Solana Pool',
      poolReserveUsd: poolRes?.data?.reserveUsd ?? 0,
      direction,
      referencePriceUsd: refPrice,
      referenceSource,
      referenceFetchedAtMs,
      baselineJupiterPriceUsd: jupCurveRes.data.baselineJupiterPriceUsd,
      crossVenueBasisBps: jupCurveRes.data.crossVenueBasisBps,
      slippageCurve: chartCurve,
      allQuotedTiers: allPoints,
      twapRecommendation: twap,
      exitLadder,
      executionPacing,
      tradeFlow,
      derivatives,
      tokenizedStocks: rwaRes.data,
      provenance: {
        sources: [
          'CoinGecko Analyst API (/simple/price, /simple/token_price, /pools/{pool}/trades, /ohlcv/hour?limit=720, /ohlcv/day?limit=90, /derivatives, /coins/markets?category=tokenized-stock)',
          'Jupiter Quote API v1 (lite-api.jup.ag/swap/v1/quote — live per-step ladder quotes)',
        ],
        cached: jupCurveRes.cached,
        ageSeconds: jupCurveRes.ageSeconds,
        fetchedAtMs: Date.now(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, 'Execution audit failed') },
      { status: 500 }
    );
  }
}
