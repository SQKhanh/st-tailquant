import { withTtlCache } from '@/adapters/cache';
import {
  getBatchSolanaTokenPrices,
  getExpandedPerpDerivativesTickers,
  getFreshSolSpotUsd,
} from '@/adapters/coingecko';
import { fetchJupiterQuote } from '@/adapters/jupiter';
import {
  CARRY_CANDIDATE_TOKENS,
  PERP_ROUND_TRIP_TAKER_BPS,
  computeCashAndCarryRow,
  summarizeCashAndCarryScan,
  type CarryCandidateToken,
  type CashAndCarryRow,
  type CashAndCarryScanResult,
} from '@/domain/execution/carry-scanner';
import { analyzeDerivativesDivergence } from '@/domain/execution/flow-derivatives';
import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import { clampInt, clampNumber } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface CarryScanServiceResult {
  scan: CashAndCarryScanResult;
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

function linkAbortSignal(signal: AbortSignal | undefined, timeoutMs: number): {
  fanSig: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('Carry scan deadline exceeded')), timeoutMs);
  const onParentAbort = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) onParentAbort();
    else signal.addEventListener('abort', onParentAbort, { once: true });
  }
  return {
    fanSig: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    },
  };
}

async function scanSingleCarryToken(
  token: CarryCandidateToken,
  spotPriceUsd: number,
  sizeUsd: number,
  perpRoundTripTakerBps: number,
  rawTickers: Awaited<ReturnType<typeof getExpandedPerpDerivativesTickers>>,
  signal: AbortSignal
): Promise<CashAndCarryRow> {
  const perpReport = analyzeDerivativesDivergence(rawTickers, token.perpSymbol, spotPriceUsd);
  if (!(spotPriceUsd > 0)) {
    return computeCashAndCarryRow({
      token,
      spotPriceUsd: 0,
      sizeUsd,
      perpReport,
      entrySlippageBps: null,
      exitSlippageBps: null,
      unroutable: true,
      errorReason: 'Spot USD reference price unavailable',
      perpRoundTripTakerBps,
    });
  }

  try {
    const buyAtomic = Math.max(1, Math.round(sizeUsd * 1e6)).toString();
    const sellUi = sizeUsd / spotPriceUsd;
    const sellAtomic = Math.max(1, Math.round(sellUi * 10 ** token.decimals)).toString();

    const [buyQuote, sellQuote] = await Promise.all([
      fetchJupiterQuote(USDC_MINT, token.mint, buyAtomic, 150, signal),
      fetchJupiterQuote(token.mint, USDC_MINT, sellAtomic, 150, signal),
    ]);

    const outTokenUi = Number(buyQuote.outAmount) / 10 ** token.decimals;
    const outUsdcUi = Number(sellQuote.outAmount) / 1e6;
    if (!(outTokenUi > 0) || !(outUsdcUi > 0)) {
      throw new Error('Zero output amount returned by Jupiter');
    }

    const entryEffPx = sizeUsd / outTokenUi;
    const exitEffPx = outUsdcUi / sellUi;
    const entrySlippageBps = ((entryEffPx - spotPriceUsd) / spotPriceUsd) * 10_000;
    const exitSlippageBps = ((spotPriceUsd - exitEffPx) / spotPriceUsd) * 10_000;

    if (entrySlippageBps > 9500 || exitSlippageBps > 9500 || entrySlippageBps + exitSlippageBps > 9500) {
      throw new Error('Depth exhausted (>95% round-trip slippage)');
    }

    const routeLabels = Array.from(
      new Set([
        ...(buyQuote.routePlan || []).map((r) => r.swapInfo?.label || ''),
        ...(sellQuote.routePlan || []).map((r) => r.swapInfo?.label || ''),
      ].filter(Boolean))
    ).slice(0, 4);

    return computeCashAndCarryRow({
      token,
      spotPriceUsd,
      sizeUsd,
      perpReport,
      entrySlippageBps,
      exitSlippageBps,
      routeLabels,
      perpRoundTripTakerBps,
    });
  } catch (err) {
    return computeCashAndCarryRow({
      token,
      spotPriceUsd,
      sizeUsd,
      perpReport,
      entrySlippageBps: null,
      exitSlippageBps: null,
      unroutable: true,
      errorReason: err instanceof Error ? err.message : 'Jupiter round-trip unroutable',
      perpRoundTripTakerBps,
    });
  }
}

export async function runCashAndCarryService(
  input: { sizeUsd?: string | number | null; perpTakerBps?: string | number | null },
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<CarryScanServiceResult> {
  if (input.sizeUsd !== undefined && input.sizeUsd !== null && input.sizeUsd !== '') {
    const parsed = Number(input.sizeUsd);
    if (!Number.isFinite(parsed) || parsed < 100) {
      throw new ServiceHttpError(400, 'sizeUsd must be a valid number >= 100');
    }
  }
  const sizeUsd = clampInt(input.sizeUsd, 100, 5_000_000, 25_000);
  const perpTakerBps = clampNumber(
    input.perpTakerBps,
    0,
    100,
    PERP_ROUND_TRIP_TAKER_BPS
  );

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const cacheRes = await withTtlCache(
    `exec:carry:v1:${sizeUsd}:${perpTakerBps}`,
    45_000,
    async () => {
      const { fanSig, cleanup } = linkAbortSignal(undefined, 8_800);
      try {
        const mints = CARRY_CANDIDATE_TOKENS.map((t) => t.mint);
        const [pricesMap, freshSol, rawTickers] = await Promise.all([
          getBatchSolanaTokenPrices(mints).catch(() => ({} as Record<string, { priceUsd: number }>)),
          getFreshSolSpotUsd().catch(() => null),
          getExpandedPerpDerivativesTickers(fanSig).catch(() => []),
        ]);

        const rows: CashAndCarryRow[] = [];
        for (let i = 0; i < CARRY_CANDIDATE_TOKENS.length; i += 3) {
          const chunk = CARRY_CANDIDATE_TOKENS.slice(i, i + 3);
          const settled = await Promise.all(
            chunk.map((token) => {
              const spot =
                token.mint === SOL_MINT
                  ? freshSol?.data?.priceUsd || pricesMap[token.mint]?.priceUsd || 0
                  : pricesMap[token.mint]?.priceUsd || 0;
              return scanSingleCarryToken(
                token,
                spot,
                sizeUsd,
                perpTakerBps,
                rawTickers,
                fanSig
              );
            })
          );
          rows.push(...settled);
        }

        return summarizeCashAndCarryScan(rows, sizeUsd, perpTakerBps);
      } finally {
        cleanup();
      }
    },
    { signal }
  );

  telemetry?.recordCacheState(cacheRes);
  return {
    scan: cacheRes.data,
    cached: cacheRes.cached,
    stale: cacheRes.stale,
    fetchedAt: cacheRes.fetchedAt,
    ageSeconds: cacheRes.ageSeconds,
  };
}
