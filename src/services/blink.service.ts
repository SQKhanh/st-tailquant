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
import { clampInt, isValidBase58, type RequestHeadersLike } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

const DEFAULT_ALLOWED_HOSTS = new Set([
  'tailquant.vercel.app',
  'st-tailquant.vercel.app',
  'localhost',
  '127.0.0.1',
]);

function getConfiguredPublicOrigin(): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        return `https://${parsed.host}`;
      }
    } catch {
      // ignore invalid env URL
    }
  }
  return 'https://st-tailquant.vercel.app';
}

export function resolvePublicActionOrigin(req: RequestHeadersLike, fallbackUrl: string): string {
  const configuredOrigin = getConfiguredPublicOrigin();
  const allowedHosts = new Set(DEFAULT_ALLOWED_HOSTS);
  try {
    allowedHosts.add(new URL(configuredOrigin).hostname.toLowerCase());
  } catch {
    // ignore
  }

  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const rawHost = fwdHost || req.headers.get('host')?.trim() || '';
  if (rawHost && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)) {
    const hostnameOnly = rawHost.split(':')[0].toLowerCase();
    if (allowedHosts.has(hostnameOnly)) {
      const isLocal = hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1';
      return isLocal ? `http://${rawHost}` : `https://${rawHost}`;
    }
  }

  try {
    const parsedFallback = new URL(fallbackUrl);
    if (allowedHosts.has(parsedFallback.hostname.toLowerCase())) {
      const isLocal =
        parsedFallback.hostname === 'localhost' || parsedFallback.hostname === '127.0.0.1';
      return isLocal ? parsedFallback.origin : `https://${parsedFallback.host}`;
    }
  } catch {
    // ignore malformed fallback URL
  }
  return configuredOrigin;
}

async function resolveMintContext(mint: string) {
  const clean = mint.trim();
  if (!isValidBase58(clean)) {
    throw new ServiceHttpError(400, 'Invalid Solana token mint address');
  }
  if (clean === USDC_MINT) {
    throw new ServiceHttpError(
      400,
      'Cannot construct a Blink swap from USDC into USDC — select SOL or another target SPL mint.'
    );
  }

  const preset = PRESET_TOKENS.find((t) => t.mint === clean);
  const [metaMap, poolsRes, authInfo] = await Promise.all([
    getTokenMetadataBatch([clean]).catch(
      () =>
        ({}) as Record<
          string,
          { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }
        >
    ),
    preset?.defaultPool
      ? getPoolDetails(preset.defaultPool)
          .then((r) => [r.data])
          .catch(() => [])
      : getTokenPools(clean)
          .then((r) => r.data)
          .catch(() => []),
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
  const curveRes =
    spotUsd > 0
      ? await auditJupiterSlippageCurve({
          targetMint: ctx.mint,
          targetDecimals: ctx.decimals,
          referencePriceUsd: spotUsd,
          direction: 'buy',
          orderTiersUsd: [100, 1000],
        }).catch(() => null)
      : null;

  const tier1k = curveRes?.data?.points.find(
    (p) => p.orderUsd === 1000 && !p.error && !p.unroutable && p.slippageBps !== null
  );
  const impactText =
    tier1k && tier1k.slippageBps !== null ? `${fmtNum(tier1k.slippageBps, 1)} bps` : 'unroutable';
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

  const amountUsd = clampInt(amountUsdRaw, 1, 50_000, 100);
  const atomicUsdc = Math.max(1, Math.round(amountUsd * 1e6)).toString();

  telemetry?.addUpstream('jupiter');
  const quote = await fetchJupiterQuote(USDC_MINT, ctx.mint, atomicUsdc, 75);
  const expectedUi = Number(quote.outAmount) / 10 ** ctx.decimals;
  const swapTransaction = await fetchJupiterUnsignedSwapTx(quote, account);

  if (!swapTransaction) {
    throw new ServiceHttpError(
      502,
      `Jupiter swap transaction serializer failed for ${fmtUsd(amountUsd)} ${ctx.symbol}. Retry or check wallet account rent/ATA readiness.`
    );
  }

  return {
    type: 'transaction',
    transaction: swapTransaction,
    message: `TailQuant audited unsigned swap ready: ${fmtUsd(amountUsd)} USDC -> ~${fmtNum(expectedUi, 4)} ${ctx.symbol} (sign in wallet).`,
  };
}
