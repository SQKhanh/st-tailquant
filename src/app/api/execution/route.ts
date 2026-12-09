import { NextRequest, NextResponse } from 'next/server';
import {
  getBatchSolanaTokenPrices,
  getPoolDetails,
  getPoolTrades,
  getTokenizedStocksBoard,
} from '@/lib/coingecko';
import { analyzeTradeFlow, recommendTwapSplits } from '@/lib/execution';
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

    const [prices, authInfo, poolRes, tradesRes, rwaRes] = await Promise.all([
      getBatchSolanaTokenPrices([effectiveMint]),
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
    ]);

    const refPrice =
      prices[effectiveMint]?.priceUsd ||
      poolRes?.data?.basePriceUsd ||
      1;
    const decimals = authInfo.decimals ?? 6;

    const jupCurveRes = await auditJupiterSlippageCurve({
      targetMint: effectiveMint,
      targetDecimals: decimals,
      referencePriceUsd: refPrice,
      direction,
      orderTiersUsd: [100, 1000, 5000, 25000],
    });

    const twap = recommendTwapSplits(jupCurveRes.data, 25_000, 25);
    const tradeFlow = analyzeTradeFlow(tradesRes.data);

    return NextResponse.json({
      mint: effectiveMint,
      symbol: preset?.symbol || poolRes?.data?.baseSymbol || effectiveMint.slice(0, 6),
      poolAddress: pool,
      poolName: poolRes?.data?.name || 'Solana Pool',
      poolReserveUsd: poolRes?.data?.reserveUsd ?? 0,
      direction,
      referencePriceUsd: refPrice,
      slippageCurve: jupCurveRes.data,
      twapRecommendation: twap,
      tradeFlow,
      tokenizedStocks: rwaRes.data,
      provenance: {
        sources: [
          'CoinGecko Analyst API (/simple/token_price, /pools/{pool}/trades, /coins/markets?category=tokenized-stock)',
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
