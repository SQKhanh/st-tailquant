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

function positiveU64(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n;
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
        if (data?.inputMint === inputMint && data.outputMint === outputMint &&
            data.inAmount === amountAtomic && positiveU64(data.outAmount)) return data;
        lastError = 'Invalid Jupiter quote';
        break;
      } catch (err) {
        if (signal?.aborted) throw new Error('Request aborted by client');
        lastError = err instanceof Error ? err.message : String(err);
        if (lastError === 'TimeoutError' || /timeout|abort/i.test(lastError)) break;
      }
    }
  }
  throw new Error(lastError);
}

async function loadQuote(
  inputMint: string,
  outputMint: string,
  amountAtomic: string,
  slippageBps = 50,
  signal?: AbortSignal
) {
  if (!positiveU64(amountAtomic)) throw new Error('Invalid input amount');
  const safeSlip = Math.round(slippageBps);
  const key = `jupq:v2:${inputMint}:${outputMint}:${amountAtomic}:${safeSlip}`;
  const res = await withTtlCache(
    key,
    30_000,
    () => rawFetchJupiterQuote(inputMint, outputMint, amountAtomic, safeSlip),
    { signal }
  );
  if (res.stale) throw new Error('Fresh Jupiter quote unavailable');
  return res;
}

export async function fetchJupiterQuote(...params: Parameters<typeof loadQuote>): Promise<JupiterQuoteRaw> {
  return (await loadQuote(...params)).data;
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

  if (!Number.isFinite(referencePriceUsd) || referencePriceUsd <= 0 ||
      !Number.isInteger(targetDecimals) || targetDecimals < 0 || targetDecimals > 18 ||
      orderTiersUsd.some(n => !Number.isSafeInteger(n) || n < 100)) {
    throw new Error('Invalid price, decimals or tier');
  }
  const normalizedTiers = Array.from(new Set([100, ...orderTiersUsd])).sort((a,b) => a-b);
  const cacheKey = `jupcurve:v4:${targetMint}:${targetDecimals}:${referencePriceUsd}:${direction}:${normalizedTiers.join(',')}`;

  const result = await withTtlCache(cacheKey, 45_000, async () => {
    const buy = direction === 'buy';
    const scale = 10 ** targetDecimals;
    const rawQuotes = await Promise.all(
      normalizedTiers.map(async (orderUsd) => {
        try {
          const atoms = buy ? orderUsd * 1e6 : (orderUsd / referencePriceUsd) * scale;
          if (atoms < 1 || !Number.isFinite(atoms)) throw new Error('Unrepresentable amount');
          const amount = Math.round(atoms).toString();
          const inputAmountUi = Number(amount) / (buy ? 1e6 : scale);
          const expectedOutUi = buy ? orderUsd / referencePriceUsd : inputAmountUi * referencePriceUsd;
          // The notional printed to cents must match the actual atomic quantity.
          if (!buy && Math.abs(expectedOutUi - orderUsd) >= 0.005) throw new Error('Coarse token units');
          const q = await fetchJupiterQuote(
            buy ? USDC_MINT : targetMint, buy ? targetMint : USDC_MINT, amount, 100
          );
          const jupiterOutUi = Number(q.outAmount) / (buy ? scale : 1e6);
          return {
            orderUsd, inputAmountUi, expectedOutUi, jupiterOutUi,
            effectivePrice: buy ? inputAmountUi / jupiterOutUi : jupiterOutUi / inputAmountUi,
            jupiterPriceImpactPct: q.priceImpactPct?.trim() && Number.isFinite(Number(q.priceImpactPct))
              ? Math.abs(Number(q.priceImpactPct) * 100) : null,
            routeLabels: Array.from(new Set((q.routePlan || []).map(r => r.swapInfo?.label || 'Route'))),
          };
        } catch {
          return {
            orderUsd, inputAmountUi: 0, expectedOutUi: 0, jupiterOutUi: 0, effectivePrice: 0,
            jupiterPriceImpactPct: null, routeLabels: [] as string[],
            error: 'Quote unavailable', errorReason: 'Quote unavailable',
          };
        }
      })
    );

    const baselinePrice = rawQuotes[0].effectivePrice;
    if (!(baselinePrice > 0)) throw new Error('Fresh $100 reference quote unavailable');
    const crossVenueBasisBps = buy
      ? ((baselinePrice - referencePriceUsd) / referencePriceUsd) * 10_000
      : computeExecutionSlippageBps(baselinePrice, referencePriceUsd);

    const points: SlippageTierPoint[] = rawQuotes.map((q) => {
      if (q.error || q.effectivePrice <= 0) {
        return {
          ...q,
          referencePrice: baselinePrice,
          slippageBps: null,
          crossVenueBasisBps: 0,
          hiddenCostUsd: 0,
          unroutable: false,
        };
      }
      const rawBasisBps =
        direction === 'buy'
          ? ((q.effectivePrice - referencePriceUsd) / referencePriceUsd) * 10_000
          : computeExecutionSlippageBps(q.effectivePrice, referencePriceUsd);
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
  }, { shouldCache: data => data.points.every(p => !p.error), signal });
  if (result.stale) throw new Error('Fresh Jupiter curve unavailable');
  return result;
}

export async function pingJupiter() {
  try {
    const q = await loadQuote(SOL_MINT, USDC_MINT, '100000000', 50);
    return { ok: true, solOutUsdc: Number(q.data.outAmount) / 1e6, observedAtMs: q.fetchedAt };
  } catch {
    return { ok: false, solOutUsdc: null };
  }
}
