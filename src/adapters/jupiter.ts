import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import {
  computeBuyValueLossBps,
  computeExecutionSlippageBps,
  computeHiddenCostUsd,
} from '@/domain/shared/slippage-math';
import type { SlippageTierPoint } from '@/domain/shared/types';
import { withTtlCache } from './cache';

const JUPITER_BASES = ['https://lite-api.jup.ag/swap/v1', 'https://api.jup.ag/swap/v1'];

export interface JupiterQuoteRaw {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

async function rawFetchJupiterQuote(
  inputMint: string,
  outputMint: string,
  amountAtomic: string,
  slippageBps = 50,
  signal?: AbortSignal
): Promise<JupiterQuoteRaw> {
  const deadline = Date.now() + 8_000;
  let lastError = 'Jupiter quote unreachable';
  for (const base of JUPITER_BASES) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) throw new Error('Request aborted by client');
      const remMs = deadline - Date.now();
      if (remMs <= 200) throw new Error(lastError);
      try {
        const url = `${base}/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(amountAtomic)}&slippageBps=${Math.round(slippageBps)}`;
        const tSig = AbortSignal.timeout(Math.min(3_000, remMs));
        const sig = signal && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, tSig]) : tSig;
        const res = await fetch(url, {
          signal: sig,
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (res.status === 429 || res.status >= 500) {
          lastError = `HTTP ${res.status} from Jupiter`;
          if (attempt === 0 && deadline - Date.now() > 400) {
            await new Promise((r) => setTimeout(r, 120 + Math.floor(Math.random() * 120)));
            continue;
          }
          break;
        }
        if (!res.ok) {
          lastError = `HTTP ${res.status} from Jupiter`;
          break;
        }
        const data = (await res.json()) as JupiterQuoteRaw;
        if (data && data.outAmount) return data;
        lastError = 'No Jupiter liquidity route found';
      } catch (err) {
        if (signal?.aborted) throw new Error('Request aborted by client');
        lastError = err instanceof Error ? err.message : String(err);
        if (lastError === 'TimeoutError' || /timeout|abort/i.test(lastError)) break;
      }
    }
  }
  throw new Error(lastError);
}

export async function fetchJupiterQuote(
  inputMint: string,
  outputMint: string,
  amountAtomic: string,
  slippageBps = 50,
  signal?: AbortSignal
): Promise<JupiterQuoteRaw> {
  const safeSlip = Math.round(slippageBps);
  const key = `jupq:v1:${inputMint}:${outputMint}:${amountAtomic}:${safeSlip}`;
  const res = await withTtlCache(key, 30_000, () =>
    rawFetchJupiterQuote(inputMint, outputMint, amountAtomic, safeSlip, signal)
  );
  return res.data;
}

export async function fetchJupiterUnsignedSwapTx(
  quoteResponse: JupiterQuoteRaw,
  userPublicKey: string
): Promise<string | null> {
  for (const base of JUPITER_BASES) {
    try {
      const res = await fetch(`${base}/swap`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          quoteResponse,
          userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { swapTransaction?: string };
        if (json.swapTransaction) return json.swapTransaction;
      }
    } catch {
      // Fallback cleanly to next host
    }
  }
  return null;
}

export async function auditJupiterSlippageCurve(params: {
  targetMint: string;
  targetDecimals: number;
  referencePriceUsd: number;
  direction?: 'buy' | 'sell';
  orderTiersUsd?: number[];
  signal?: AbortSignal;
}) {
  const {
    targetMint,
    targetDecimals,
    referencePriceUsd,
    direction = 'buy',
    orderTiersUsd = [100, 1000, 5000, 25000],
    signal,
  } = params;

  const normalizedTiers = Array.from(
    new Set([100, ...orderTiersUsd.map((n) => Math.max(1, Math.round(n)))])
  ).sort((a, b) => a - b);
  const cacheKey = `jupcurve:v3:${targetMint}:${direction}:${normalizedTiers.join(',')}`;

  return withTtlCache(cacheKey, 45_000, async () => {
    const safePrice = Math.max(1e-9, referencePriceUsd);
    const rawQuotes = await Promise.all(
      normalizedTiers.map(async (orderUsd) => {
        try {
          if (direction === 'buy') {
            const inAtomic = Math.max(1, Math.round(orderUsd * 1e6)).toString();
            const q = await fetchJupiterQuote(USDC_MINT, targetMint, inAtomic, 100, signal);
            const jupOutUi = Number(q.outAmount) / 10 ** targetDecimals;
            return {
              orderUsd,
              inputAmountUi: orderUsd,
              expectedOutUi: orderUsd / safePrice,
              jupiterOutUi: jupOutUi,
              effectivePrice: jupOutUi > 0 ? orderUsd / jupOutUi : safePrice,
              jupiterPriceImpactPct: Math.abs(Number(q.priceImpactPct || 0) * 100),
              routeLabels: Array.from(
                new Set((q.routePlan || []).map((r) => r.swapInfo?.label || 'Route').filter(Boolean))
              ),
            };
          }
          const inputUi = orderUsd / safePrice;
          const inAtomic = Math.max(1, Math.round(inputUi * 10 ** targetDecimals)).toString();
          const q = await fetchJupiterQuote(targetMint, USDC_MINT, inAtomic, 100, signal);
          const jupOutUsdc = Number(q.outAmount) / 1e6;
          return {
            orderUsd,
            inputAmountUi: inputUi,
            expectedOutUi: orderUsd,
            jupiterOutUi: jupOutUsdc,
            effectivePrice: inputUi > 0 ? jupOutUsdc / inputUi : safePrice,
            jupiterPriceImpactPct: Math.abs(Number(q.priceImpactPct || 0) * 100),
            routeLabels: Array.from(
              new Set((q.routePlan || []).map((r) => r.swapInfo?.label || 'Route').filter(Boolean))
            ),
          };
        } catch (err) {
          return {
            orderUsd,
            inputAmountUi: direction === 'buy' ? orderUsd : orderUsd / safePrice,
            expectedOutUi: 0,
            jupiterOutUi: 0,
            effectivePrice: 0,
            jupiterPriceImpactPct: 0,
            routeLabels: [] as string[],
            unroutable: true,
            errorReason: err instanceof Error ? err.message : 'Quote failed',
            error: err instanceof Error ? err.message : 'Quote failed',
          };
        }
      })
    );

    const baseTier = rawQuotes.find((q) => !q.error && q.effectivePrice > 0);
    const baselinePrice = baseTier?.effectivePrice || safePrice;
    const crossVenueBasisBps =
      safePrice > 0 && baselinePrice > 0
        ? direction === 'buy'
          ? ((baselinePrice - safePrice) / safePrice) * 10_000
          : computeExecutionSlippageBps(baselinePrice, safePrice)
        : 0;

    const points: SlippageTierPoint[] = rawQuotes.map((q) => {
      if (q.error || q.effectivePrice <= 0) {
        return {
          ...q,
          referencePrice: baselinePrice,
          slippageBps: null,
          crossVenueBasisBps: 0,
          hiddenCostUsd: 0,
          unroutable: true,
          errorReason: q.errorReason || q.error || 'No Jupiter route available',
        };
      }
      const rawBasisBps =
        direction === 'buy'
          ? ((q.effectivePrice - safePrice) / safePrice) * 10_000
          : computeExecutionSlippageBps(q.effectivePrice, safePrice);
      const rawSizeImpactBps =
        direction === 'buy'
          ? computeBuyValueLossBps(q.effectivePrice, baselinePrice)
          : computeExecutionSlippageBps(q.effectivePrice, baselinePrice);
      const sizeImpactBps = Math.min(10_000, Math.max(0, rawSizeImpactBps));

      return {
        orderUsd: q.orderUsd,
        inputAmountUi: q.inputAmountUi,
        expectedOutUi: q.expectedOutUi,
        jupiterOutUi: q.jupiterOutUi,
        effectivePrice: q.effectivePrice,
        referencePrice: baselinePrice,
        slippageBps: sizeImpactBps,
        crossVenueBasisBps: rawBasisBps,
        hiddenCostUsd: computeHiddenCostUsd(q.orderUsd, sizeImpactBps),
        jupiterPriceImpactPct: q.jupiterPriceImpactPct,
        routeLabels: q.routeLabels,
        unroutable: false,
      };
    });

    return { points, baselineJupiterPriceUsd: baselinePrice, crossVenueBasisBps };
  });
}

export async function pingJupiter(): Promise<{ ok: boolean; solOutUsdc: number | null }> {
  try {
    const q = await fetchJupiterQuote(SOL_MINT, USDC_MINT, '100000000', 50);
    return { ok: true, solOutUsdc: Number(q.outAmount) / 1e6 };
  } catch {
    return { ok: false, solOutUsdc: null };
  }
}
