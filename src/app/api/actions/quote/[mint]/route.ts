import { NextRequest, NextResponse } from 'next/server';
import { ACTION_CORS_HEADERS } from '@/app/actions.json/route';
import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getTokenMetadataBatch,
  getTokenPools,
} from '@/lib/coingecko';
import { computeHiddenCostUsd } from '@/lib/execution';
import { fetchJupiterQuote } from '@/lib/jupiter';
import { PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/lib/presets';
import {
  checkRateLimit,
  clampNumber,
  getClientIpKey,
  isValidBase58,
  sanitizeErrorMessage,
} from '@/lib/security';
import { getTokenMintAuthorities } from '@/lib/solana';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const rl = checkRateLimit(`blink-get:${getClientIpKey(req)}`, 120, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { message: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { ...ACTION_CORS_HEADERS, 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { mint } = await context.params;
    if (!isValidBase58(mint)) {
      return NextResponse.json(
        { message: 'Invalid base58 Solana token mint address' },
        { status: 400, headers: ACTION_CORS_HEADERS }
      );
    }
    const targetMint = mint === USDC_MINT ? SOL_MINT : mint.trim();
    const preset = PRESET_TOKENS.find((t) => t.mint === targetMint);

    const [prices, freshSol, poolsRes, metaMap, authInfo] = await Promise.all([
      getBatchSolanaTokenPrices([targetMint]).catch(
        () => ({} as Record<string, { priceUsd: number; volume24hUsd: number }>)
      ),
      targetMint === SOL_MINT ? getFreshSolSpotUsd().catch(() => null) : Promise.resolve(null),
      getTokenPools(targetMint).catch(() => ({ data: [] })),
      getTokenMetadataBatch([targetMint]).catch(
        () => ({} as Record<string, { symbol: string; name: string; reserveUsd: number | null }>)
      ),
      preset
        ? Promise.resolve({ decimals: preset.decimals })
        : getTokenMintAuthorities(targetMint).catch(() => ({ decimals: 6 })),
    ]);

    const cleanTopPool = poolsRes.data.find((p) => !p.isAnomalyFlagged && p.reserveUsd > 0) || poolsRes.data[0];
    const topPoolTvlUsd = cleanTopPool?.reserveUsd ?? metaMap[targetMint]?.reserveUsd ?? 0;

    const priceUsd =
      targetMint === SOL_MINT && freshSol?.data?.priceUsd
        ? freshSol.data.priceUsd
        : prices[targetMint]?.priceUsd || cleanTopPool?.basePriceUsd || 0;

    const meta = metaMap[targetMint];
    const symbol = preset?.symbol || meta?.symbol || targetMint.slice(0, 6);
    const decimals = authInfo.decimals ?? 6;

    // Live Jupiter $100 vs $1,000 size-induced impact (isolated cleanly from CoinGecko cross-venue basis!)
    let slipBadge = 'Live Jupiter quote audited · Non-custodial (0 bps fee)';
    try {
      const [q100, q1000] = await Promise.all([
        fetchJupiterQuote(USDC_MINT, targetMint, String(100 * 1e6), 50),
        fetchJupiterQuote(USDC_MINT, targetMint, String(1000 * 1e6), 50),
      ]);
      const out100 = Number(q100.outAmount) / 10 ** decimals;
      const out1000 = Number(q1000.outAmount) / 10 ** decimals;
      const eff100 = out100 > 0 ? 100 / out100 : priceUsd;
      const eff1000 = out1000 > 0 ? 1000 / out1000 : priceUsd;
      const impactBps =
        eff100 > 0 && eff1000 > 0 ? Math.max(0, ((eff1000 - eff100) / eff100) * 10_000) : 0;
      const crossBasisBps =
        priceUsd > 0 && eff100 > 0 ? ((eff100 - priceUsd) / priceUsd) * 10_000 : 0;
      slipBadge = `$1K Impact: ${impactBps.toFixed(1)} bps ($${computeHiddenCostUsd(1000, impactBps).toFixed(2)}) · Venue Basis: ${crossBasisBps >= 0 ? '+' : ''}${crossBasisBps.toFixed(1)} bps`;
    } catch {
      // Graceful fallback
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
        title: `TailQuant Non-Custodial Swap: USDC -> ${symbol}`,
        description: `Spot Ref (CoinGecko): $${priceUsd.toFixed(priceUsd >= 1 ? 2 : 6)} | ${slipBadge} | Top Pool TVL: $${Math.round(topPoolTvlUsd).toLocaleString()} (0 bps platform fee)`,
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
      { message: sanitizeErrorMessage(err, 'Blink metadata error') },
      { status: 500, headers: ACTION_CORS_HEADERS }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const rl = checkRateLimit(`blink-post:${getClientIpKey(req)}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { message: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { ...ACTION_CORS_HEADERS, 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { mint } = await context.params;
    if (!isValidBase58(mint)) {
      return NextResponse.json(
        { message: 'Invalid base58 Solana token mint address' },
        { status: 400, headers: ACTION_CORS_HEADERS }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { account?: string };
    const account = body?.account?.trim() || '';

    if (!isValidBase58(account)) {
      return NextResponse.json(
        { message: 'Valid Solana account public key required in request body' },
        { status: 400, headers: ACTION_CORS_HEADERS }
      );
    }

    const targetMint = mint.trim() === USDC_MINT ? SOL_MINT : mint.trim();
    const amountUsd = clampNumber(req.nextUrl.searchParams.get('amountUsd'), 1, 250_000, 100);
    const preset = PRESET_TOKENS.find((t) => t.mint === targetMint);

    const [prices, freshSol, metaMap, authInfo] = await Promise.all([
      getBatchSolanaTokenPrices([targetMint]).catch(() => ({} as Record<string, { priceUsd: number }>)),
      targetMint === SOL_MINT ? getFreshSolSpotUsd().catch(() => null) : Promise.resolve(null),
      getTokenMetadataBatch([targetMint]).catch(
        () => ({} as Record<string, { symbol: string; name: string }>)
      ),
      preset
        ? Promise.resolve({ decimals: preset.decimals })
        : getTokenMintAuthorities(targetMint).catch(() => ({ decimals: 6 })),
    ]);

    const symbol = preset?.symbol || metaMap[targetMint]?.symbol || targetMint.slice(0, 6);
    const refPrice =
      targetMint === SOL_MINT && freshSol?.data?.priceUsd
        ? freshSol.data.priceUsd
        : prices[targetMint]?.priceUsd ?? 0;
    const decimals = authInfo.decimals ?? 6;
    const inAtomic = Math.round(amountUsd * 1e6).toString();

    const [qBase, quote] = await Promise.all([
      fetchJupiterQuote(USDC_MINT, targetMint, String(100 * 1e6), 50).catch(() => null),
      fetchJupiterQuote(USDC_MINT, targetMint, inAtomic, 50),
    ]);

    const outUi = Number(quote.outAmount) / 10 ** decimals;
    const effPrice = outUi > 0 ? amountUsd / outUi : refPrice;
    const baseOutUi = qBase ? Number(qBase.outAmount) / 10 ** decimals : 0;
    const effBasePrice = baseOutUi > 0 ? 100 / baseOutUi : effPrice;
    const sizeImpactBps =
      effBasePrice > 0 && effPrice > 0 ? Math.max(0, ((effPrice - effBasePrice) / effBasePrice) * 10_000) : 0;
    const basisBps =
      refPrice > 0 && effPrice > 0 ? ((effPrice - refPrice) / refPrice) * 10_000 : 0;
    const routes = Array.from(
      new Set((quote.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean))
    ).join(' -> ');

    // Non-custodial unsigned swap transaction via Jupiter Swap v1 (strictly 0 bps platform fee)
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
            message: `TailQuant Non-Custodial Route (${routes || 'Jupiter'}): $${amountUsd} USDC -> ${outUi.toFixed(4)} ${symbol} (Impact ${sizeImpactBps.toFixed(1)} bps · Basis ${basisBps >= 0 ? '+' : ''}${basisBps.toFixed(1)} bps vs CG)`,
          },
          { headers: ACTION_CORS_HEADERS }
        );
      }
    }

    return NextResponse.json(
      {
        type: 'completed',
        title: 'TailQuant Quote Audit Ready',
        message: `Live Jupiter quote audited ($${amountUsd} USDC -> ${outUi.toFixed(4)} ${symbol}, Size Impact ${sizeImpactBps.toFixed(1)} bps via ${routes || 'Jupiter'}, 0 bps fee). Fund USDC ATA to sign swap tx.`,
      },
      { headers: ACTION_CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { message: sanitizeErrorMessage(err, 'Blink quote execution error') },
      { status: 500, headers: ACTION_CORS_HEADERS }
    );
  }
}
