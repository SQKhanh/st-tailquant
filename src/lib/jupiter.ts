import { withTtlCache } from './cache';
import { computeExecutionSlippageBps, computeHiddenCostUsd } from './execution';
import { USDC_MINT } from './presets';
import type { SlippageTierPoint } from './types';

const JUPITER_BASES = ['https://lite-api.jup.ag/swap/v1', 'https://api.jup.ag/swap/v1'];

export interface JupiterQuoteRaw {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct?: string;
  routePlan?: Array<{
    swapInfo?: {
      label?: string;
    };
  }>;
}

export async function fetchJupiterQuote(
  inputMint: string,
  outputMint: string,
  amountAtomic: string,
  slippageBps = 50
): Promise<JupiterQuoteRaw> {
  let lastError = 'Jupiter quote unreachable';
  for (const base of JUPITER_BASES) {
    try {
      const url = `${base}/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(amountAtomic)}&slippageBps=${slippageBps}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(8_000),
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status} from ${base}`;
        continue;
      }
      const data = (await res.json()) as JupiterQuoteRaw;
      if (data && data.outAmount) {
        return data;
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}

/**
 * Audit multi-size USDC -> Token (or Token -> USDC) execution slippage via Jupiter
 * vs CoinGecko spot reference price.
 */
export async function auditJupiterSlippageCurve(params: {
  targetMint: string;
  targetDecimals: number;
  referencePriceUsd: number;
  direction?: 'buy' | 'sell';
  orderTiersUsd?: number[];
}) {
  const {
    targetMint,
    targetDecimals,
    referencePriceUsd,
    direction = 'buy',
    orderTiersUsd = [100, 1000, 5000, 25000],
  } = params;

  const cacheKey = `jupcurve:${targetMint}:${direction}:${orderTiersUsd.join(',')}`;
  return withTtlCache(cacheKey, 45_000, async () => {
    const safePrice = Math.max(1e-9, referencePriceUsd);
    const points = await Promise.all(
      orderTiersUsd.map(async (orderUsd): Promise<SlippageTierPoint> => {
        try {
          if (direction === 'buy') {
            // Buying target token with USDC (6 decimals)
            const inAtomic = Math.max(1, Math.round(orderUsd * 1e6)).toString();
            const q = await fetchJupiterQuote(USDC_MINT, targetMint, inAtomic, 100);
            const jupOutUi = Number(q.outAmount) / 10 ** targetDecimals;
            const expectedOutUi = orderUsd / safePrice;
            const effectivePrice = jupOutUi > 0 ? orderUsd / jupOutUi : safePrice;
            // For buy: paying HIGHER effectivePrice than referencePriceUsd is negative slippage
            const slippageBps =
              safePrice > 0 && effectivePrice > 0
                ? ((effectivePrice - safePrice) / safePrice) * 10_000
                : 0;
            return {
              orderUsd,
              inputAmountUi: orderUsd,
              expectedOutUi,
              jupiterOutUi: jupOutUi,
              effectivePrice,
              referencePrice: safePrice,
              slippageBps,
              hiddenCostUsd: computeHiddenCostUsd(orderUsd, Math.max(0, slippageBps)),
              jupiterPriceImpactPct: Math.abs(Number(q.priceImpactPct || 0) * 100),
              routeLabels: Array.from(
                new Set((q.routePlan || []).map((r) => r.swapInfo?.label || 'Route').filter(Boolean))
              ),
            };
          } else {
            // Selling target token into USDC
            const inputUi = orderUsd / safePrice;
            const inAtomic = Math.max(1, Math.round(inputUi * 10 ** targetDecimals)).toString();
            const q = await fetchJupiterQuote(targetMint, USDC_MINT, inAtomic, 100);
            const jupOutUsdc = Number(q.outAmount) / 1e6;
            const effectivePrice = inputUi > 0 ? jupOutUsdc / inputUi : safePrice;
            const slippageBps = computeExecutionSlippageBps(effectivePrice, safePrice);
            return {
              orderUsd,
              inputAmountUi: inputUi,
              expectedOutUi: orderUsd,
              jupiterOutUi: jupOutUsdc,
              effectivePrice,
              referencePrice: safePrice,
              slippageBps,
              hiddenCostUsd: computeHiddenCostUsd(orderUsd, Math.max(0, slippageBps)),
              jupiterPriceImpactPct: Math.abs(Number(q.priceImpactPct || 0) * 100),
              routeLabels: Array.from(
                new Set((q.routePlan || []).map((r) => r.swapInfo?.label || 'Route').filter(Boolean))
              ),
            };
          }
        } catch (err) {
          return {
            orderUsd,
            inputAmountUi: direction === 'buy' ? orderUsd : orderUsd / safePrice,
            expectedOutUi: 0,
            jupiterOutUi: 0,
            effectivePrice: 0,
            referencePrice: safePrice,
            slippageBps: 0,
            hiddenCostUsd: 0,
            jupiterPriceImpactPct: 0,
            routeLabels: [],
            error: err instanceof Error ? err.message : 'Quote failed',
          };
        }
      })
    );
    return points;
  });
}

export async function pingJupiter(): Promise<{ ok: boolean; solOutUsdc: number | null }> {
  try {
    const q = await fetchJupiterQuote(
      'So11111111111111111111111111111111111111112',
      USDC_MINT,
      '100000000',
      50
    );
    return { ok: true, solOutUsdc: Number(q.outAmount) / 1e6 };
  } catch {
    return { ok: false, solOutUsdc: null };
  }
}
