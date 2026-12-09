import { NextRequest, NextResponse } from 'next/server';
import {
  getBatchSolanaTokenPrices,
  getDerivativesTickers,
  getPoolDetails,
  getPoolTrades,
  getTokenizedStocksBoard,
} from '@/lib/coingecko';
import { analyzeDerivativesDivergence } from '@/lib/derivatives';
import { analyzeTradeFlow, buildExitLadder, recommendTwapSplits } from '@/lib/execution';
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
    const orderTiersUsd =
      Number.isFinite(customOrderUsd) && customOrderUsd >= 10 && customOrderUsd <= 500_000
        ? Array.from(new Set([100, 1000, 5000, 25000, Math.round(customOrderUsd)])).sort(
            (a, b) => a - b
          )
        : [100, 1000, 5000, 25000];

    const [prices, authInfo, poolRes, tradesRes, rwaRes, derivRes] = await Promise.all([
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
      orderTiersUsd,
    });

    const targetTwapUsd = orderTiersUsd[orderTiersUsd.length - 1] || 25_000;
    const twap = recommendTwapSplits(jupCurveRes.data.points, targetTwapUsd, 25);
    const exitLadder = buildExitLadder(jupCurveRes.data.points, targetTwapUsd, twap.optimalSlices);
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
      slippageCurve: jupCurveRes.data.points,
      twapRecommendation: twap,
      exitLadder,
      tradeFlow,
      derivatives,
      tokenizedStocks: rwaRes.data,
      provenance: {
        sources: [
          'CoinGecko Analyst API (/simple/token_price, /pools/{pool}/trades, /derivatives, /coins/markets?category=tokenized-stock)',
          'Jupiter Quote API v1 (lite-api.jup.ag/swap/v1/quote)',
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
