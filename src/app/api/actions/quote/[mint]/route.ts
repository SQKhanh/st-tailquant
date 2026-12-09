import { NextRequest, NextResponse } from 'next/server';
import { ACTION_CORS_HEADERS } from '@/app/actions.json/route';
import { getBatchSolanaTokenPrices, getTokenMetadataBatch } from '@/lib/coingecko';
import { computeHiddenCostUsd } from '@/lib/execution';
import { fetchJupiterQuote } from '@/lib/jupiter';
import { PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/lib/presets';
import { getTokenMintAuthorities, isValidSolanaAddress } from '@/lib/solana';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const { mint } = await context.params;
    const cleanMint = isValidSolanaAddress(mint) ? mint : SOL_MINT;
    const targetMint = cleanMint === USDC_MINT ? SOL_MINT : cleanMint;
    const preset = PRESET_TOKENS.find((t) => t.mint === targetMint);

    const [prices, metaMap, authInfo] = await Promise.all([
      getBatchSolanaTokenPrices([targetMint]).catch(() => ({} as Record<string, { priceUsd: number; volume24hUsd: number; marketCapUsd: number; change24hPct: number }>)),
      getTokenMetadataBatch([targetMint]).catch(() => ({} as Record<string, { symbol: string; name: string; reserveUsd: number | null }>)),
      preset
        ? Promise.resolve({ decimals: preset.decimals })
        : getTokenMintAuthorities(targetMint).catch(() => ({ decimals: 6 })),
    ]);

    const priceUsd = prices[targetMint]?.priceUsd ?? 0;
    const meta = metaMap[targetMint];
    const symbol = preset?.symbol || meta?.symbol || targetMint.slice(0, 6);
    const decimals = authInfo.decimals ?? 6;

    // Live Jupiter $1,000 benchmark quote for Blink slippage badge
    let slipBadge = 'Live quote audited';
    try {
      const q = await fetchJupiterQuote(USDC_MINT, targetMint, String(1000 * 1e6), 50);
      const jupOutUi = Number(q.outAmount) / 10 ** decimals;
      const effPrice = jupOutUi > 0 ? 1000 / jupOutUi : priceUsd;
      const bps =
        priceUsd > 0 && effPrice > 0 ? ((effPrice - priceUsd) / priceUsd) * 10_000 : 0;
      slipBadge = `$1K Slippage: ${bps.toFixed(1)} bps ($${computeHiddenCostUsd(1000, Math.max(0, bps)).toFixed(2)})`;
    } catch {
      // Keep graceful badge
    }

    const fwdHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const fwdProto =
      req.headers.get('x-forwarded-proto') ||
      (fwdHost?.includes('localhost') || fwdHost?.startsWith('127.') ? 'http' : 'https');
    const envAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const prodEnvUrl =
      envAppUrl && !envAppUrl.includes('localhost') && !envAppUrl.includes('127.0.0.1')
        ? envAppUrl.replace(/\/$/, '')
        : null;
    const origin = prodEnvUrl || (fwdHost ? `${fwdProto}://${fwdHost}` : req.nextUrl.origin);

    return NextResponse.json(
      {
        type: 'action',
        icon: `${origin}/tailquant-icon.svg`,
        title: `TailQuant Slippage-Audited Swap: USDC -> ${symbol}`,
        description: `Spot Ref (CoinGecko): $${priceUsd.toFixed(priceUsd >= 1 ? 2 : 6)} | ${slipBadge} | Liquidity Reserve: $${Math.round(meta?.reserveUsd || 0).toLocaleString()}`,
        label: `Audit & Swap ${symbol}`,
        links: {
          actions: [
            {
              type: 'transaction',
              label: `Buy $100 ${symbol}`,
              href: `/api/actions/quote/${targetMint}?amountUsd=100`,
            },
            {
              type: 'transaction',
              label: `Buy $1,000 ${symbol}`,
              href: `/api/actions/quote/${targetMint}?amountUsd=1000`,
            },
            {
              type: 'transaction',
              label: `Audit Custom USDC`,
              href: `/api/actions/quote/${targetMint}?amountUsd={amountUsd}`,
              parameters: [
                {
                  name: 'amountUsd',
                  label: 'Order size in USDC (e.g. 500)',
                  required: true,
                },
              ],
            },
          ],
        },
      },
      { headers: ACTION_CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : 'Blink metadata error' },
      { status: 500, headers: ACTION_CORS_HEADERS }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const { mint } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { account?: string };
    const account = body?.account?.trim() || '';

    if (!isValidSolanaAddress(account)) {
      return NextResponse.json(
        { message: 'Valid Solana account public key required in request body' },
        { status: 400, headers: ACTION_CORS_HEADERS }
      );
    }

    const targetMint = isValidSolanaAddress(mint) && mint !== USDC_MINT ? mint : SOL_MINT;
    const amountUsd = Math.min(250_000, Math.max(1, Number(req.nextUrl.searchParams.get('amountUsd') || 100)));
    const preset = PRESET_TOKENS.find((t) => t.mint === targetMint);

    const [prices, authInfo] = await Promise.all([
      getBatchSolanaTokenPrices([targetMint]).catch(() => ({} as Record<string, { priceUsd: number }>)),
      preset
        ? Promise.resolve({ decimals: preset.decimals })
        : getTokenMintAuthorities(targetMint).catch(() => ({ decimals: 6 })),
    ]);

    const refPrice = prices[targetMint]?.priceUsd ?? 0;
    const decimals = authInfo.decimals ?? 6;
    const inAtomic = Math.round(amountUsd * 1e6).toString();
    const quote = await fetchJupiterQuote(USDC_MINT, targetMint, inAtomic, 50);

    const outUi = Number(quote.outAmount) / 10 ** decimals;
    const effPrice = outUi > 0 ? amountUsd / outUi : refPrice;
    const slipBps =
      refPrice > 0 && effPrice > 0 ? ((effPrice - refPrice) / refPrice) * 10_000 : 0;
    const routes = Array.from(
      new Set((quote.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean))
    ).join(' -> ');

    // Build unsigned swap transaction via Jupiter Swap API
    const swapRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        quoteResponse: quote,
        userPublicKey: account,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
      }),
    });

    if (swapRes.ok) {
      const swapJson = (await swapRes.json()) as { swapTransaction?: string };
      if (swapJson.swapTransaction) {
        return NextResponse.json(
          {
            type: 'transaction',
            transaction: swapJson.swapTransaction,
            message: `TailQuant Audited Route (${routes || 'Jupiter'}): $${amountUsd} USDC -> ${outUi.toFixed(4)} (${slipBps.toFixed(1)} bps vs CoinGecko spot)`,
          },
          { headers: ACTION_CORS_HEADERS }
        );
      }
    }

    return NextResponse.json(
      {
        type: 'completed',
        title: 'TailQuant Quote Audit Ready',
        message: `Live Jupiter quote computed ($${amountUsd} USDC -> ${outUi.toFixed(4)}, ${slipBps.toFixed(1)} bps vs CoinGecko spot via ${routes || 'Jupiter'}). Fund USDC ATA to sign swap tx.`,
      },
      { headers: ACTION_CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : 'Blink quote execution error' },
      { status: 500, headers: ACTION_CORS_HEADERS }
    );
  }
}
