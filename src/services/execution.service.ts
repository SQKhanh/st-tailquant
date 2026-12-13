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
import { clampInt, clampNumber, isValidBase58 } from '@/domain/shared/security';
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

  const rawOrder = input.orderUsd ?? input.sizeUsd;
  if (rawOrder !== undefined && rawOrder !== null && rawOrder !== '') {
    const parsedOrder = Number(rawOrder);
    if (!Number.isFinite(parsedOrder) || parsedOrder < 100) {
      throw new ServiceHttpError(400, 'Order size USD must be a valid number >= 100');
    }
  }
  const orderUsd = clampInt(rawOrder, 100, 5_000_000, 25_000);

  const preset = PRESET_TOKENS.find((t) => t.mint === mint);
  let targetDecimals =
    input.decimals !== undefined && input.decimals !== null && input.decimals !== ''
      ? clampNumber(input.decimals, 0, 18, preset?.decimals ?? 6)
      : preset?.decimals ?? -1;

  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');

  let poolAddress = rawPool || preset?.defaultPool || '';
  if (!poolAddress) {
    const poolsRes = await getTokenPools(mint).catch(() => null);
    poolAddress = poolsRes?.data?.[0]?.address || '';
  }

  if (targetDecimals < 0) {
    telemetry?.addUpstream('solana-rpc');
    const auth = await getTokenMintAuthorities(mint).catch(() => null);
    targetDecimals = auth?.decimals ?? 6;
  }

  const includeDerivatives = input.includeDerivatives !== false;
  const includeRwa = input.includeRwa !== false;

  const [poolRes, tokenPoolsRes, hourlyRes, dailyRes, tradesRes, pricesMap, freshSolRes, derivsRes, rwaRes] =
    await Promise.all([
      poolAddress ? getPoolDetails(poolAddress).catch(() => null) : Promise.resolve(null),
      getTokenPools(mint).catch(() => null),
      poolAddress ? getPoolOhlcv(poolAddress, 'hour', 1, 168).catch(() => null) : Promise.resolve(null),
      poolAddress ? getPoolOhlcv(poolAddress, 'day', 1, 30).catch(() => null) : Promise.resolve(null),
      poolAddress ? getPoolTrades(poolAddress, 100).catch(() => null) : Promise.resolve(null),
      getBatchSolanaTokenPrices(mint === SOL_MINT ? [mint] : [mint, SOL_MINT]).catch(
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

  const referencePriceUsd =
    (mint === SOL_MINT ? freshSolRes?.data?.priceUsd : undefined) ||
    pricesMap[mint]?.priceUsd ||
    poolRes?.data?.basePriceUsd ||
    0;

  if (!(referencePriceUsd > 0)) {
    throw new ServiceHttpError(404, 'Unable to resolve reference USD price for token mint');
  }

  const orderTiersUsd = Array.from(
    new Set([100, 1000, 5000, 25000, ...(orderUsd > 100 ? [orderUsd] : [])])
  ).sort((a, b) => a - b);

  const curveRes = await auditJupiterSlippageCurve({
    targetMint: mint,
    targetDecimals,
    referencePriceUsd,
    direction,
    orderTiersUsd,
    signal,
  });

  telemetry?.recordCacheState(curveRes);
  if (poolRes) telemetry?.recordCacheState(poolRes);

  const symbol = preset?.symbol || poolRes?.data?.baseSymbol || mint.slice(0, 6);
  const name = preset?.name || poolRes?.data?.name || symbol;
  const twapRecommendation = recommendTwapSplits(curveRes.data.points, orderUsd, 25);
  const { rows: exitLadder, pacing } = buildExitLadder(
    curveRes.data.points,
    orderUsd,
    twapRecommendation.optimalSlices,
    {
      barsHourly: hourlyRes?.data || [],
      barsDaily: dailyRes?.data || [],
      poolVolume24hUsd: poolRes?.data?.volume24hUsd ?? 0,
      direction,
    }
  );

  const tradeFlow = analyzeTradeFlow(tradesRes?.data || []);

  const solBenchmarkSpotUsd =
    freshSolRes?.data?.priceUsd ||
    pricesMap[SOL_MINT]?.priceUsd ||
    (mint === SOL_MINT ? referencePriceUsd : 0);

  let derivatives: DerivativesDivergenceReport | null = null;
  if (derivsRes?.data) {
    const primary = analyzeDerivativesDivergence(derivsRes.data, symbol, referencePriceUsd);
    derivatives =
      primary.venueCount > 0 || symbol === 'SOL'
        ? primary
        : analyzeDerivativesDivergence(derivsRes.data, 'SOL', solBenchmarkSpotUsd, {
            requestedSymbol: symbol,
            isSolanaBenchmark: true,
          });
  }

  const tier1k = curveRes.data.points.find(
    (p) => !p.error && !p.unroutable && p.slippageBps !== null && p.orderUsd >= 1000
  );
  const roundTripByMint: Record<string, number> =
    tier1k && tier1k.slippageBps !== null
      ? { [mint]: Math.max(8, Math.round(tier1k.slippageBps * 2)) }
      : {};
  const tokenizedStocks = rwaRes?.data
    ? enrichTokenizedStocksWithNetArb(rwaRes.data, roundTripByMint)
    : [];
  const dislocations = scanCrossDexDislocations(
    tokenPoolsRes?.data || [],
    Math.min(orderUsd, 10_000)
  );

  return {
    mint,
    symbol,
    name,
    decimals: targetDecimals,
    poolAddress,
    poolReserveUsd: poolRes?.data?.reserveUsd ?? 0,
    poolVolume24hUsd: poolRes?.data?.volume24hUsd ?? 0,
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
