import { NextRequest, NextResponse } from 'next/server';
import {
  getBatchSolanaTokenPrices,
  getDerivativesTickers,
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
import { getTokenMintAuthorities } from '@/lib/solana';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const mint = sp.get('mint') || SOL_MINT;
    const preset = PRESET_TOKENS.find((t) => t.mint === mint);
    const pool = sp.get('pool') || preset?.defaultPool || 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
    const direction = sp.get('direction') === 'sell' ? 'sell' : 'buy';

    // If USDC is passed by mistake, switch to SOL
    const effectiveMint = mint === USDC_MINT ? SOL_MINT : mint;

    const customOrderUsd = Number(sp.get('customOrderUsd') || 0);
    const hasCustomOrder =
      Number.isFinite(customOrderUsd) && customOrderUsd >= 10 && customOrderUsd <= 500_000;
    const chartTiersUsd = hasCustomOrder
      ? Array.from(new Set([100, 1000, 5000, 25000, Math.round(customOrderUsd)])).sort(
          (a, b) => a - b
        )
      : [100, 1000, 5000, 25000];

    const targetTwapUsd = hasCustomOrder ? Math.round(customOrderUsd) : 25_000;
    // Query REAL Jupiter quotes for EVERY Exit Ladder step size (1x, 4x, 10x, 25x) in addition to standard chart tiers!
    const perStepClipTiersUsd = LADDER_CLIP_STEPS.map((c) => Math.max(10, Math.round(targetTwapUsd / c)));
    const allOrderTiersUsd = Array.from(new Set([...chartTiersUsd, ...perStepClipTiersUsd])).sort(
      (a, b) => a - b
    );

    const [prices, authInfo, poolRes, tradesRes, rwaRes, derivRes, ohlcvHourRes, ohlcvDayRes] =
      await Promise.all([
        getBatchSolanaTokenPrices([effectiveMint, SOL_MINT]),
        preset
          ? Promise.resolve({ decimals: preset.decimals, mintAuthorityActive: false, freezeAuthorityActive: false })
          : getTokenMintAuthorities(effectiveMint).catch(() => ({
              decimals: 6,
              mintAuthorityActive: null,
              freezeAuthorityActive: null,
            })),
        getPoolDetails(pool).catch(() => null),
        getPoolTrades(pool, 50).catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
        getTokenizedStocksBoard().catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
        getDerivativesTickers().catch(() => ({ data: [], cached: false, ageSeconds: 0 })),
        getPoolOhlcv(pool, 'hour', 1, 720).catch(() => ({ data: [] })),
        getPoolOhlcv(pool, 'day', 1, 90).catch(() => ({ data: [] })),
      ]);

    const refPrice =
      prices[effectiveMint]?.priceUsd ||
      poolRes?.data?.basePriceUsd ||
      1;
    const solSpot = prices[SOL_MINT]?.priceUsd || refPrice;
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
      derivatives = analyzeDerivativesDivergence(derivRes.data, 'SOL', solSpot, {
        requestedSymbol: baseSymbol,
        isSolanaBenchmark: true,
      });
    }

    return NextResponse.json({
      mint: effectiveMint,
      symbol: baseSymbol,
      poolAddress: pool,
      poolName: poolRes?.data?.name || 'Solana Pool',
      poolReserveUsd: poolRes?.data?.reserveUsd ?? 0,
      direction,
      referencePriceUsd: refPrice,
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
          'CoinGecko Analyst API (/simple/token_price, /pools/{pool}/trades, /ohlcv/hour?limit=720, /ohlcv/day?limit=90, /derivatives, /coins/markets?category=tokenized-stock)',
          'Jupiter Quote API v1 (lite-api.jup.ag/swap/v1/quote — live per-step ladder quotes)',
        ],
        cached: jupCurveRes.cached,
        ageSeconds: jupCurveRes.ageSeconds,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Execution audit failed' },
      { status: 500 }
    );
  }
}
