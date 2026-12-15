export type {
  SlippageTierPoint,
  TradePrint,
  TokenizedStockRow,
  RawDerivativeTicker,
} from '../shared/types';

export interface DerivativesTickerRow {
  market: string;
  symbol: string;
  markPriceUsd: number;
  indexPriceUsd: number;
  fundingRatePct: number;
  annualizedFundingPct: number;
  basisPct: number;
  dexSpreadBps: number;
  openInterestUsd: number;
  volume24hUsd: number;
}

export interface DerivativesDivergenceReport {
  baseSymbol: string;
  requestedSymbol?: string;
  isSolanaBenchmark?: boolean;
  solanaDexSpotUsd: number;
  venueCount: number;
  totalOpenInterestUsd: number;
  totalVolume24hUsd: number;
  oiWeightedFundingPct: number;
  annualizedFundingPct: number;
  avgDexBasisBps: number;
  regime: 'CROWDED_LONG' | 'CROWDED_SHORT' | 'BASIS_DISLOCATION' | 'BALANCED';
  tickers: DerivativesTickerRow[];
}

export interface TradeFlowSummary {
  totalTrades: number;
  buyCount: number;
  sellCount: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  totalVolumeUsd: number;
  orderFlowImbalance: number;
  buyVwapUsd: number;
  sellVwapUsd: number;
  vwapSpreadBps: number;
  medianTradeUsd: number;
  p95TradeUsd: number;
  whaleSharePct: number;
  anomalousCount: number;
  recentPrints: import('../shared/types').TradePrint[];
}

export type HourlyVolSource = 'hourly' | 'daily' | 'assumed';

export interface ExecutionPacingSummary {
  hourlyVolSource: HourlyVolSource;
  avgDailyVolumeUsd: number;
  avgHourlyVolumeUsd: number;
  hourlyVolPct: number;
  dailyVolPct: number;
  ohlcvHourBars: number;
  ohlcvDayBars: number;
  participationPacing: Array<{
    capPct: 5 | 10 | 20;
    durationHours: number;
    durationLabel: string;
  }>;
}

export interface ExitLadderRow {
  label: string;
  clips: number;
  clipSizeUsd: number;
  unroutable?: boolean;
  estimatedSlippageBps: number | null;
  totalSlippageCostUsd: number;
  netProceedsUsd: number;
  savingsVsSingleClipUsd: number | null;
  hasLiveJupiterQuote: boolean;
  routeLabels: string[];
  scheduleDurationHours: number;
  almgrenDrift90Bps: number;
  almgrenDrift90Usd: number;
  bestCase90CostUsd: number;
  worstCase90CostUsd: number;
  historicalReplayWinRatePct: number | null;
  historicalReplaySampleCount: number;
  historicalMedianAdvantageUsd: number | null;
}

export interface ExecutionMatrixRow {
  rank: number;
  symbol: string;
  name: string;
  mint: string;
  poolAddress: string;
  badge: string;
  isRwa: boolean;
  reserveUsd: number;
  poolVolume24hUsd: number;
  referencePriceUsd: number | null;
  unavailableReason?: 'Reference unavailable' | 'Quotes unavailable' | 'Timed out';
  hourlyVolSource?: HourlyVolSource;
  scheduleDurationHours?: number;
  clipAtQuotedTier?: boolean;
  crossVenueBasisBps: number;
  singleClipImpactBps: number | null;
  singleClipCostUsd: number;
  optimalSlices: number;
  optimalClipSizeUsd: number;
  optimalTwapImpactBps: number | null;
  optimalTwapCostUsd: number;
  /** Signed one-clip cost minus split cost. Null when either baseline is unavailable. */
  savingsUsd: number | null;
  hourlyVolPct: number;
  almgrenDrift90Usd: number;
  netAllInCostBps: number;
  status: 'ROUTABLE' | 'LIQUIDITY_EXHAUSTED' | 'UNROUTABLE' | 'UNAVAILABLE';
  fillabilityTier: 'NOT_MEASURED' | 'INSTITUTIONAL_DEEP' | 'MODERATE_TWAP' | 'THIN_TAIL' | 'LIQUIDITY_EXHAUSTED' | 'UNROUTABLE';
}

export interface ExecutionDepthMatrixResult {
  orderSizeUsd: number;
  direction: 'buy' | 'sell';
  rows: ExecutionMatrixRow[];
  bestSymbol: string;
  worstSymbol: string;
  dispersionBps: number;
}
