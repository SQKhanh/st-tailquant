import {
  getBatchSolanaTokenPrices,
  getFreshSolSpotUsd,
  getPoolDetails,
  getTokenMetadataBatch,
  getTokenPools,
} from '@/adapters/coingecko';
import {
  auditJupiterSlippageCurve,
  fetchJupiterQuote,
  fetchJupiterUnsignedSwapTx,
} from '@/adapters/jupiter';
import { getTokenMintAuthorities } from '@/adapters/solana-rpc';
import { fmtNum, fmtPrice, fmtUsd } from '@/domain/shared/format';
import { PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { clampNumber, isValidBase58, type RequestHeadersLike } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export function resolvePublicActionOrigin(req: RequestHeadersLike, fallbackUrl: string): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || req.headers.get('host')?.trim() || '';
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';

  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
    return envUrl.replace(/\/$/, '');
  }
  try {
    return new URL(fallbackUrl).origin;
  } catch {
    return 'https://tailquant.vercel.app';
  }
}

async function resolveMintContext(mint: string) {
  const clean = mint.trim();
  if (!isValidBase58(clean)) {
    throw new ServiceHttpError(400, 'Invalid Solana token mint address');
  }

  const preset = PRESET_TOKENS.find((t) => t.mint === clean);
  const [metaMap, poolsRes, authInfo] = await Promise.all([
    getTokenMetadataBatch([clean]).catch(() => ({} as Record<string, { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }>)),
    preset?.defaultPool ? getPoolDetails(preset.defaultPool).then((r) => [r.data]).catch(() => []) : getTokenPools(clean).then((r) => r.data).catch(() => []),
    preset ? Promise.resolve(null) : getTokenMintAuthorities(clean).catch(() => null),
  ]);

  const meta = metaMap[clean];
  const topPool = poolsRes[0];
  return {
    mint: clean,
    symbol: preset?.symbol || meta?.symbol || topPool?.baseSymbol || clean.slice(0, 6),
    name: preset?.name || meta?.name || topPool?.name || 'Solana Token',
    decimals: preset?.decimals ?? authInfo?.decimals ?? 6,
    topPoolReserveUsd: topPool?.reserveUsd ?? meta?.reserveUsd ?? 0,
    fallbackPriceUsd: topPool?.basePriceUsd ?? 0,
  };
}

export async function buildBlinkGetPayload(
  mint: string,
  origin: string,
  telemetry?: TelemetryContext
) {
  const ctx = await resolveMintContext(mint);
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const [pricesMap, freshSol] = await Promise.all([
    getBatchSolanaTokenPrices([ctx.mint]).catch(() => ({} as Record<string, { priceUsd: number }>)),
    ctx.mint === SOL_MINT ? getFreshSolSpotUsd().catch(() => null) : Promise.resolve(null),
  ]);

  const spotUsd = freshSol?.data?.priceUsd || pricesMap[ctx.mint]?.priceUsd || ctx.fallbackPriceUsd;
  const curveRes = spotUsd > 0
    ? await auditJupiterSlippageCurve({
        targetMint: ctx.mint,
        targetDecimals: ctx.decimals,
        referencePriceUsd: spotUsd,
        direction: 'buy',
        orderTiersUsd: [100, 1000],
      }).catch(() => null)
    : null;

  const tier1k = curveRes?.data?.points.find((p) => p.orderUsd === 1000 && !p.error);
  const impactText = tier1k ? `${fmtNum(tier1k.slippageBps, 1)} bps` : 'n/a';
  const tvlText = ctx.topPoolReserveUsd > 0 ? fmtUsd(ctx.topPoolReserveUsd, true) : 'Live Pool';

  return {
    type: 'action',
    icon: `${origin}/opengraph-image`,
    title: `TailQuant Slippage-Audited Swap: ${ctx.symbol}`,
    description: `CoinGecko Spot: ${spotUsd > 0 ? fmtPrice(spotUsd) : 'Live'} | $1K Impact: ${impactText} vs $100 | Top Pool TVL: ${tvlText}`,
    label: `Buy ${ctx.symbol}`,
    links: {
      actions: [
        {
          type: 'transaction',
          label: `Buy $100 ${ctx.symbol}`,
          href: `${origin}/api/actions/quote/${ctx.mint}?amountUsd=100`,
        },
        {
          type: 'transaction',
          label: `Buy $1K ${ctx.symbol}`,
          href: `${origin}/api/actions/quote/${ctx.mint}?amountUsd=1000`,
        },
        {
          type: 'transaction',
          label: `Buy $5K ${ctx.symbol}`,
          href: `${origin}/api/actions/quote/${ctx.mint}?amountUsd=5000`,
        },
      ],
    },
  };
}

export async function buildBlinkPostPayload(
  mint: string,
  amountUsdRaw: string | number | null,
  accountRaw: unknown,
  telemetry?: TelemetryContext
) {
  const ctx = await resolveMintContext(mint);
  const account = typeof accountRaw === 'string' ? accountRaw.trim() : '';
  if (!isValidBase58(account)) {
    throw new ServiceHttpError(400, 'Invalid Solana account public key');
  }

  const amountUsd = clampNumber(amountUsdRaw, 1, 50_000, 100);
  const atomicUsdc = Math.max(1, Math.round(amountUsd * 1e6)).toString();

  telemetry?.addUpstream('jupiter');
  const quote = await fetchJupiterQuote(USDC_MINT, ctx.mint, atomicUsdc, 75);
  const expectedUi = Number(quote.outAmount) / 10 ** ctx.decimals;
  const swapTransaction = await fetchJupiterUnsignedSwapTx(quote, account);

  if (!swapTransaction) {
    return {
      type: 'completed',
      message: `Jupiter live route verified for ${fmtUsd(amountUsd)} -> ${fmtNum(expectedUi, 4)} ${ctx.symbol}. Wallet fee account initialization required for direct tx serialization.`,
    };
  }

  return {
    type: 'transaction',
    transaction: swapTransaction,
    message: `TailQuant audited unsigned swap ready: ${fmtUsd(amountUsd)} USDC -> ~${fmtNum(expectedUi, 4)} ${ctx.symbol} (sign in wallet).`,
  };
}
