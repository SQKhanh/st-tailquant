import type { LpSource } from './lp-evidence';
import { getDerivativesTickers, getPoolOhlcv } from '@/adapters/coingecko';
import { analyzeDerivativesDivergence } from '@/domain/execution/flow-derivatives';
import {
  computeHedgedCarrySummary,
  type BreakEvenVolatilityReport,
  type DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import type { LpPoolEvaluation } from '@/domain/lp/types';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import { buildVolatilityProfile } from '@/domain/shared/volatility';

/** Fetch quote/base pair-ratio hourly OHLCV (`currency=token`, 168h..720h) falling back to USD candles if sparse. */
export async function fetchPairRatioOhlcv(poolAddress: string, signal?: AbortSignal, limit = 168) {
  const tokenRes = await getPoolOhlcv(poolAddress, 'hour', 1, limit, signal, 'token').catch(() => null);
  if (tokenRes && tokenRes.data.length >= 5) return tokenRes;
  return getPoolOhlcv(poolAddress, 'hour', 1, limit, signal, 'usd');
}

/** Fetch realized pair volatility for each secondary LP pool independently so /SOL != /USDC. */
export async function fetchSecondaryVolByPool(
  pools: SolanaPoolSummary[],
  leadAddr: string,
  leadVol: number,
  signal?: AbortSignal
) {
  const sources: LpSource[] = [];
  const map: Record<string, number> = { [leadAddr]: leadVol };
  const others = pools.filter((p) => p.address !== leadAddr && !p.isAnomalyFlagged).slice(0, 5);
  const res = await Promise.allSettled(others.map((p) => fetchPairRatioOhlcv(p.address, signal)));
  others.forEach((p, idx) => {
    const r = res[idx];
    if (r?.status === 'fulfilled' && r.value.data.length >= 5) {
      sources.push(r.value);
      map[p.address] = buildVolatilityProfile(r.value.data).annualizedVol;
    }
  });
  return { volByPool: map, sources };
}

/** Compute server-side delta-hedged carry summary, blocking synthetic CEX stock perp matches on xStocks. */
export async function buildServerHedgedCarrySummary(
  leadEval: LpPoolEvaluation | undefined,
  leadPool: SolanaPoolSummary | undefined,
  realizedVolPct: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): Promise<(BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null> {
  if (!leadEval || !leadPool) return null;

  const derivsRes = await getDerivativesTickers().catch(() => null);
  const isXStock = leadPool.baseSymbol.length >= 5 && /x$/i.test(leadPool.baseSymbol);
  let perpAnnualFundingPct = 0;
  let perpVenue = isXStock
    ? 'No Native Solana xStock Perp — Spot/LP Exposure Only'
    : `No Direct ${leadPool.baseSymbol} Perp`;
  let hasDirectPerp = false;

  if (derivsRes?.data) {
    const direct = analyzeDerivativesDivergence(
      derivsRes.data,
      leadPool.baseSymbol,
      leadPool.basePriceUsd
    );
    if (direct.venueCount > 0) {
      hasDirectPerp = true;
      perpAnnualFundingPct = direct.annualizedFundingPct;
      perpVenue = direct.tickers[0]?.market || `${leadPool.baseSymbol} Perp`;
    }
  }

  return computeHedgedCarrySummary({
    effectiveRangeFeeAprPct: leadEval.effectiveRangeFeeAprPct,
    clmmEfficiencyMultiplier: leadEval.clmmEfficiencyMultiplier,
    timeInRangeProbPct: leadEval.timeInRangeProbPct,
    expectedLvrCostPct: leadEval.expectedLvrCostPct,
    rebalanceDragPct: leadEval.rebalanceDragPct,
    realizedVolPct,
    horizonDays,
    perpAnnualFundingPct,
    perpVenue,
    hasDirectPerp,
    targetSymbol: leadPool.baseSymbol,
    lowerRatio,
    upperRatio,
  });
}
