import {
  getBatchSolanaTokenPrices,
  getExpandedPerpDerivativesTickers,
  getFreshSolSpotUsd,
  getPoolDetails,
  getPoolOhlcv,
  getPoolTrades,
  getTokenizedStocksBoard,
  getTokenPools,
} from '@/adapters/coingecko';
import { auditJupiterSlippageCurve } from '@/adapters/jupiter';
import { getTokenMintAuthorities } from '@/adapters/solana-rpc';
import { scanCrossDexDislocations, type CrossDexDislocationRow } from '@/domain/execution/cross-dex';
import { analyzeDerivativesDivergence, analyzeTradeFlow } from '@/domain/execution/flow-derivatives';
import { buildExitLadder } from '@/domain/execution/ladder';
import { recommendTwapSplits } from '@/domain/execution/pacing';
import { enrichTokenizedStocksWithNetArb } from '@/domain/execution/rwa-arb';
import type {
  DerivativesDivergenceReport,
  ExecutionPacingSummary,
  ExitLadderRow,
  SlippageTierPoint,
  TokenizedStockRow,
  TradeFlowSummary,
} from '@/domain/execution/types';
import { PRESET_TOKENS, SOL_MINT } from '@/domain/shared/presets';
import { orderNotional, orderTiers, referenceForMint } from './execution-input';
import { isValidBase58 } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface ExecutionQueryInput {
  mint?: string | null;
  pool?: string | null;
  decimals?: string | number | null;
  orderUsd?: string | number | null;
  sizeUsd?: string | number | null;
  direction?: string | null;
  includeDerivatives?: boolean;
  includeRwa?: boolean;
}

export interface ExecutionServiceResult {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  poolAddress: string;
  poolReserveUsd: number;
  poolVolume24hUsd: number;
  direction: 'buy' | 'sell';
  orderUsd: number;
  referencePriceUsd: number;
  baselineJupiterPriceUsd: number;
  crossVenueBasisBps: number;
  curve: SlippageTierPoint[];
  twapRecommendation: {
    optimalSlices: number;
    recommendedSliceUsd: number;
    recommendedSliceSlippageBps: number | null;
    exceedsTargetBps: boolean;
    estimatedSavedUsd: number | null;
    unroutable?: boolean;
  };
  exitLadder: ExitLadderRow[];
  pacing: ExecutionPacingSummary;
  tradeFlow: TradeFlowSummary;
  derivatives: DerivativesDivergenceReport | null;
  tokenizedStocks: TokenizedStockRow[];
  dislocations: CrossDexDislocationRow[];
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

export async function runExecutionService(
  input: ExecutionQueryInput,
  telemetry?: TelemetryContext,
  signal?: AbortSignal
): Promise<ExecutionServiceResult> {
  const mint = (input.mint || SOL_MINT).trim();
  if (!isValidBase58(mint)) {
    throw new ServiceHttpError(400, 'Invalid Solana token mint address');
  }

  const rawPool = input.pool?.trim() || '';
  if (rawPool && !isValidBase58(rawPool)) {
    throw new ServiceHttpError(400, 'Invalid Solana pool address');
  }

  const rawDir = (input.direction || 'buy').trim().toLowerCase();
  if (rawDir !== 'buy' && rawDir !== 'sell') {
    throw new ServiceHttpError(400, 'Direction must be "buy" or "sell"');
  }
  const direction = rawDir as 'buy' | 'sell';

  const orderUsd = orderNotional(input.orderUsd ?? input.sizeUsd);
  const preset = PRESET_TOKENS.find((t) => t.mint === mint);
  const hint = input.decimals == null || input.decimals === '' ? null : Number(input.decimals);
  if (hint !== null && (!Number.isInteger(hint) || hint < 0 || hint > 18)) {
    throw new ServiceHttpError(400, 'Invalid token decimals');
  }
  if (!preset) telemetry?.addUpstream('solana-rpc');
  const targetDecimals = preset?.decimals ??
    (await getTokenMintAuthorities(mint).catch(() => null))?.decimals;
  if (targetDecimals == null || !Number.isInteger(targetDecimals) || targetDecimals < 0 || targetDecimals > 18) {
    throw new ServiceHttpError(503, 'Token decimals could not be verified');
  }
  if (hint !== null && hint !== targetDecimals) {
    throw new ServiceHttpError(400, 'Decimals do not match the selected mint');
  }

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  const tokenPools = getTokenPools(mint).catch(() => null);
  const poolAddress = rawPool || preset?.defaultPool || (await tokenPools)?.data?.[0]?.address || '';

  const includeDerivatives = input.includeDerivatives !== false;
  const includeRwa = input.includeRwa !== false;

  const [poolRes, tokenPoolsRes, hourlyRes, dailyRes, tradesRes, pricesMap, freshSolRes, derivsRes, rwaRes] =
    await Promise.all([
      poolAddress ? getPoolDetails(poolAddress).catch(() => null) : Promise.resolve(null),
      tokenPools,
      poolAddress ? getPoolOhlcv(poolAddress, 'hour', 1, 168).catch(() => null) : Promise.resolve(null),
      poolAddress ? getPoolOhlcv(poolAddress, 'day', 1, 30).catch(() => null) : Promise.resolve(null),
      poolAddress ? getPoolTrades(poolAddress, 100).catch(() => null) : Promise.resolve(null),
      getBatchSolanaTokenPrices(mint === SOL_MINT ? [mint] : [mint, SOL_MINT], true).catch(
        () => ({} as Record<string, { priceUsd: number }>)
      ),
      getFreshSolSpotUsd().catch(() => null),
      includeDerivatives
        ? getExpandedPerpDerivativesTickers(signal)
            .then((data) => ({ data }))
            .catch(() => null)
        : Promise.resolve(null),
      includeRwa ? getTokenizedStocksBoard().catch(() => null) : Promise.resolve(null),
    ]);

  const solSpot = referenceForMint(SOL_MINT, freshSolRes?.stale ? null : freshSolRes?.data.priceUsd)
    ?? referenceForMint(SOL_MINT, pricesMap[SOL_MINT]?.priceUsd);
  const cleanPool = poolRes?.stale || poolRes?.data.isAnomalyFlagged ? null : poolRes?.data;
  const referencePriceUsd = referenceForMint(mint, mint === SOL_MINT ? solSpot : pricesMap[mint]?.priceUsd, cleanPool);
  if (referencePriceUsd === null) {
    throw new ServiceHttpError(404, 'Unable to resolve reference USD price for token mint');
  }
  if (rawPool && poolRes?.data && poolRes.data.baseMint !== mint && poolRes.data.quoteMint !== mint) {
    throw new ServiceHttpError(400, 'Selected pool does not contain this mint');
  }

  const curveRes = await auditJupiterSlippageCurve({
    targetMint: mint,
    targetDecimals,
    referencePriceUsd,
    direction,
    orderTiersUsd: orderTiers(orderUsd),
    signal,
  }).catch(() => null);

  const target = curveRes?.data.points.find(p => p.orderUsd === orderUsd);
  if (!curveRes || curveRes.stale || !target || target.error || target.unroutable || target.slippageBps == null) {
    throw new ServiceHttpError(503, 'Fresh execution quotes unavailable. Retry shortly.');
  }
  telemetry?.recordCacheState(curveRes);
  if (poolRes) telemetry?.recordCacheState(poolRes);

  const symbol = preset?.symbol || (poolRes?.data?.quoteMint === mint
    ? poolRes.data.quoteSymbol : poolRes?.data?.baseSymbol) || mint.slice(0, 6);
  const name = preset?.name || poolRes?.data?.name || symbol;
  // Pool candles and trade direction default to the base mint. A quote-side
  // asset must not inherit the other token's volatility or buy/sell flow.
  const sameBase = cleanPool?.baseMint === mint;
  const twapRecommendation = recommendTwapSplits(curveRes.data.points, orderUsd, 25);
  const { rows: exitLadder, pacing } = buildExitLadder(
    curveRes.data.points,
    orderUsd,
    twapRecommendation.optimalSlices,
    {
      barsHourly: sameBase && !hourlyRes?.stale ? hourlyRes?.data ?? [] : [],
      barsDaily: sameBase && !dailyRes?.stale ? dailyRes?.data ?? [] : [],
      poolVolume24hUsd: cleanPool?.volume24hUsd ?? 0,
      direction,
    }
  );

  const tradeFlow = analyzeTradeFlow(sameBase && !tradesRes?.stale ? tradesRes?.data ?? [] : []);

  let derivatives: DerivativesDivergenceReport | null = null;
  if (derivsRes?.data) {
    const primary = analyzeDerivativesDivergence(derivsRes.data, symbol, referencePriceUsd);
    if (primary.venueCount > 0) derivatives = primary;
    else if (mint !== SOL_MINT && solSpot !== null) {
      const benchmark = analyzeDerivativesDivergence(derivsRes.data, 'SOL', solSpot, {
        requestedSymbol: symbol, isSolanaBenchmark: true,
      });
      if (benchmark.venueCount > 0) derivatives = benchmark;
    }
  }

  const tier1k = curveRes.data.points.find(
    (p) => !p.error && !p.unroutable && p.slippageBps !== null && p.orderUsd === 1000
  );
  const roundTripByMint: Record<string, number> =
    tier1k && tier1k.slippageBps !== null
      ? { [mint]: Math.max(8, Math.round(tier1k.slippageBps * 2)) }
      : {};
  const tokenizedStocks = rwaRes?.data && !rwaRes.stale
    ? enrichTokenizedStocksWithNetArb(rwaRes.data, roundTripByMint)
    : [];
  const dislocations = scanCrossDexDislocations(
    tokenPoolsRes?.stale ? [] : tokenPoolsRes?.data.filter(p => p.baseMint === mint) ?? [],
    Math.min(orderUsd, 10_000)
  );

  return {
    mint,
    symbol,
    name,
    decimals: targetDecimals,
    poolAddress,
    poolReserveUsd: cleanPool?.reserveUsd ?? 0,
    poolVolume24hUsd: cleanPool?.volume24hUsd ?? 0,
    direction,
    orderUsd,
    referencePriceUsd,
    baselineJupiterPriceUsd: curveRes.data.baselineJupiterPriceUsd,
    crossVenueBasisBps: curveRes.data.crossVenueBasisBps,
    curve: curveRes.data.points,
    twapRecommendation,
    exitLadder,
    pacing,
    tradeFlow,
    derivatives,
    tokenizedStocks,
    dislocations,
    cached: curveRes.cached,
    stale: curveRes.stale,
    fetchedAt: curveRes.fetchedAt,
    ageSeconds: curveRes.ageSeconds,
  };
}
