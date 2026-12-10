import { SOL_MINT } from '@/domain/shared/presets';
import type { DerivativesDivergenceReport } from './types';

export interface CarryCandidateToken {
  symbol: string;
  name: string;
  mint: string;
  decimals: number;
  perpSymbol: string;
  perpProxyNote?: string;
}

export const PERP_ROUND_TRIP_TAKER_BPS = 10; // 5 bps entry + 5 bps exit institutional taker assumption

export const CARRY_CANDIDATE_TOKENS: readonly CarryCandidateToken[] = [
  {
    symbol: 'SOL',
    name: 'Wrapped SOL',
    mint: SOL_MINT,
    decimals: 9,
    perpSymbol: 'SOL',
  },
  {
    symbol: 'cbBTC',
    name: 'Coinbase Wrapped BTC',
    mint: 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij',
    decimals: 8,
    perpSymbol: 'BTC',
    perpProxyNote: 'BTC Perp Proxy',
  },
  {
    symbol: 'wETH',
    name: 'Wrapped Ether (Wormhole)',
    mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
    decimals: 8,
    perpSymbol: 'ETH',
    perpProxyNote: 'ETH Perp Proxy',
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    decimals: 6,
    perpSymbol: 'JUP',
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    decimals: 5,
    perpSymbol: 'BONK',
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    decimals: 6,
    perpSymbol: 'WIF',
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    decimals: 6,
    perpSymbol: 'RAY',
  },
  {
    symbol: 'PYTH',
    name: 'Pyth Network',
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    decimals: 6,
    perpSymbol: 'PYTH',
  },
  {
    symbol: 'JTO',
    name: 'Jito',
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    decimals: 9,
    perpSymbol: 'JTO',
  },
];

export type CarryStatus =
  | 'POSITIVE_CARRY'
  | 'SUB_FRICTION'
  | 'NEGATIVE_CARRY'
  | 'NO_PERP'
  | 'UNROUTABLE';

export interface CashAndCarryRow {
  symbol: string;
  name: string;
  mint: string;
  perpSymbol: string;
  perpProxyNote?: string;
  spotPriceUsd: number;
  sizeUsd: number;
  venueCount: number;
  topVenue: string | null;
  totalOpenInterestUsd: number;
  annualizedFundingPct: number | null;
  entrySlippageBps: number | null;
  exitSlippageBps: number | null;
  roundTripSlippageBps: number | null;
  roundTripSlippageUsd: number | null;
  perpRoundTripTakerBps: number;
  totalFrictionBps: number | null;
  netAnnualizedCarryPct: number | null;
  breakEvenHoldingDays: number | null;
  breakEvenLabel: string;
  status: CarryStatus;
  routeLabels: string[];
  errorReason?: string;
}

export interface CashAndCarryScanResult {
  sizeUsd: number;
  perpRoundTripTakerBps: number;
  rows: CashAndCarryRow[];
  bestCarrySymbol: string | null;
  bestNetCarryPct: number | null;
  routableCount: number;
  positiveCount: number;
}

export function computeCashAndCarryRow(params: {
  token: CarryCandidateToken;
  spotPriceUsd: number;
  sizeUsd: number;
  perpReport: DerivativesDivergenceReport;
  entrySlippageBps: number | null;
  exitSlippageBps: number | null;
  routeLabels?: string[];
  unroutable?: boolean;
  errorReason?: string;
  perpRoundTripTakerBps?: number;
}): CashAndCarryRow {
  const {
    token,
    spotPriceUsd,
    sizeUsd,
    perpReport,
    entrySlippageBps,
    exitSlippageBps,
    routeLabels = [],
    unroutable = false,
    errorReason,
    perpRoundTripTakerBps = PERP_ROUND_TRIP_TAKER_BPS,
  } = params;

  const safePerpTaker = Math.max(0, Number.isFinite(perpRoundTripTakerBps) ? perpRoundTripTakerBps : PERP_ROUND_TRIP_TAKER_BPS);
  const hasPerp = perpReport.venueCount > 0 && Number.isFinite(perpReport.annualizedFundingPct);
  const annualizedFundingPct = hasPerp ? perpReport.annualizedFundingPct : null;
  const topVenue = perpReport.tickers[0]?.market ?? null;

  if (
    unroutable ||
    entrySlippageBps === null ||
    exitSlippageBps === null ||
    !Number.isFinite(entrySlippageBps) ||
    !Number.isFinite(exitSlippageBps)
  ) {
    return {
      symbol: token.symbol,
      name: token.name,
      mint: token.mint,
      perpSymbol: token.perpSymbol,
      perpProxyNote: token.perpProxyNote,
      spotPriceUsd,
      sizeUsd,
      venueCount: perpReport.venueCount,
      topVenue,
      totalOpenInterestUsd: perpReport.totalOpenInterestUsd,
      annualizedFundingPct,
      entrySlippageBps: entrySlippageBps !== null && Number.isFinite(entrySlippageBps) ? entrySlippageBps : null,
      exitSlippageBps: exitSlippageBps !== null && Number.isFinite(exitSlippageBps) ? exitSlippageBps : null,
      roundTripSlippageBps: null,
      roundTripSlippageUsd: null,
      perpRoundTripTakerBps: safePerpTaker,
      totalFrictionBps: null,
      netAnnualizedCarryPct: null,
      breakEvenHoldingDays: null,
      breakEvenLabel: 'UNROUTABLE',
      status: 'UNROUTABLE',
      routeLabels,
      errorReason: errorReason || 'Jupiter round-trip route unavailable at notional size',
    };
  }

  const roundTripSlippageBps = Math.max(0, entrySlippageBps + exitSlippageBps);
  const roundTripSlippageUsd = (sizeUsd * roundTripSlippageBps) / 10_000;
  const totalFrictionBps = roundTripSlippageBps + safePerpTaker;
  const totalFrictionPct = totalFrictionBps / 100;

  if (!hasPerp || annualizedFundingPct === null) {
    return {
      symbol: token.symbol,
      name: token.name,
      mint: token.mint,
      perpSymbol: token.perpSymbol,
      perpProxyNote: token.perpProxyNote,
      spotPriceUsd,
      sizeUsd,
      venueCount: 0,
      topVenue: null,
      totalOpenInterestUsd: 0,
      annualizedFundingPct: null,
      entrySlippageBps,
      exitSlippageBps,
      roundTripSlippageBps,
      roundTripSlippageUsd,
      perpRoundTripTakerBps: safePerpTaker,
      totalFrictionBps,
      netAnnualizedCarryPct: null,
      breakEvenHoldingDays: null,
      breakEvenLabel: 'N/A (No Direct Perp)',
      status: 'NO_PERP',
      routeLabels,
    };
  }

  const netAnnualizedCarryPct = annualizedFundingPct - totalFrictionPct;
  if (annualizedFundingPct <= 0) {
    return {
      symbol: token.symbol,
      name: token.name,
      mint: token.mint,
      perpSymbol: token.perpSymbol,
      perpProxyNote: token.perpProxyNote,
      spotPriceUsd,
      sizeUsd,
      venueCount: perpReport.venueCount,
      topVenue,
      totalOpenInterestUsd: perpReport.totalOpenInterestUsd,
      annualizedFundingPct,
      entrySlippageBps,
      exitSlippageBps,
      roundTripSlippageBps,
      roundTripSlippageUsd,
      perpRoundTripTakerBps: safePerpTaker,
      totalFrictionBps,
      netAnnualizedCarryPct,
      breakEvenHoldingDays: null,
      breakEvenLabel: 'N/A (Negative Carry)',
      status: 'NEGATIVE_CARRY',
      routeLabels,
    };
  }

  const breakEvenHoldingDays = (365 * totalFrictionPct) / annualizedFundingPct;
  const status: CarryStatus = netAnnualizedCarryPct > 0 ? 'POSITIVE_CARRY' : 'SUB_FRICTION';

  return {
    symbol: token.symbol,
    name: token.name,
    mint: token.mint,
    perpSymbol: token.perpSymbol,
    perpProxyNote: token.perpProxyNote,
    spotPriceUsd,
    sizeUsd,
    venueCount: perpReport.venueCount,
    topVenue,
    totalOpenInterestUsd: perpReport.totalOpenInterestUsd,
    annualizedFundingPct,
    entrySlippageBps,
    exitSlippageBps,
    roundTripSlippageBps,
    roundTripSlippageUsd,
    perpRoundTripTakerBps: safePerpTaker,
    totalFrictionBps,
    netAnnualizedCarryPct,
    breakEvenHoldingDays,
    breakEvenLabel: `${breakEvenHoldingDays.toFixed(1)}d`,
    status,
    routeLabels,
  };
}

const STATUS_PRIORITY: Record<CarryStatus, number> = {
  POSITIVE_CARRY: 0,
  SUB_FRICTION: 1,
  NEGATIVE_CARRY: 2,
  NO_PERP: 3,
  UNROUTABLE: 4,
};

export function summarizeCashAndCarryScan(
  rows: CashAndCarryRow[],
  sizeUsd: number,
  perpRoundTripTakerBps = PERP_ROUND_TRIP_TAKER_BPS
): CashAndCarryScanResult {
  const sorted = [...rows].sort((a, b) => {
    const pDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (pDiff !== 0) return pDiff;
    const aNet = a.netAnnualizedCarryPct ?? -Infinity;
    const bNet = b.netAnnualizedCarryPct ?? -Infinity;
    if (aNet !== bNet) return bNet - aNet;
    return (a.roundTripSlippageBps ?? Infinity) - (b.roundTripSlippageBps ?? Infinity);
  });

  const bestPositive = sorted.find(
    (r) => r.status === 'POSITIVE_CARRY' && r.netAnnualizedCarryPct !== null
  );
  const routableCount = sorted.filter((r) => r.status !== 'UNROUTABLE').length;
  const positiveCount = sorted.filter((r) => r.status === 'POSITIVE_CARRY').length;

  return {
    sizeUsd,
    perpRoundTripTakerBps,
    rows: sorted,
    bestCarrySymbol: bestPositive?.symbol ?? null,
    bestNetCarryPct: bestPositive?.netAnnualizedCarryPct ?? null,
    routableCount,
    positiveCount,
  };
}
