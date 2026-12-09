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

export interface SlippageTierPoint {
  orderUsd: number;
  inputAmountUi: number;
  expectedOutUi: number;
  jupiterOutUi: number;
  effectivePrice: number;
  referencePrice: number;
  slippageBps: number;
  crossVenueBasisBps?: number;
  hiddenCostUsd: number;
  jupiterPriceImpactPct: number;
  routeLabels: string[];
  error?: string;
}

export interface TradePrint {
  txHash: string;
  timestamp: string;
  trader: string;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  priceUsd: number;
  isAnomalous: boolean;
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
  recentPrints: TradePrint[];
}

export interface TokenizedStockRow {
  id: string;
  symbol: string;
  name: string;
  image: string;
  priceUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  solanaMint?: string;
  solanaOnchainPriceUsd?: number;
  solanaPoolReserveUsd?: number;
  premiumBps?: number;
  estimatedRoundTripCostBps?: number;
  netArbSpreadBps?: number;
  isExecutableArb?: boolean;
}

export interface ExecutionPacingSummary {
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
  estimatedSlippageBps: number;
  totalSlippageCostUsd: number;
  netProceedsUsd: number;
  savingsVsSingleClipUsd: number;
  hasLiveJupiterQuote: boolean;
  routeLabels: string[];
  scheduleDurationHours: number;
  almgrenDrift90Bps: number;
  almgrenDrift90Usd: number;
  bestCase90CostUsd: number;
  worstCase90CostUsd: number;
  historicalReplayWinRatePct: number | null;
  historicalReplaySampleCount: number;
  historicalMedianAdvantageUsd: number;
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
  referencePriceUsd: number;
  crossVenueBasisBps: number;
  singleClipImpactBps: number;
  singleClipCostUsd: number;
  optimalSlices: number;
  optimalClipSizeUsd: number;
  optimalTwapImpactBps: number;
  optimalTwapCostUsd: number;
  savingsUsd: number;
  hourlyVolPct: number;
  almgrenDrift90Usd: number;
  netAllInCostBps: number;
  fillabilityTier: 'INSTITUTIONAL_DEEP' | 'MODERATE_TWAP' | 'THIN_TAIL';
}

export interface ExecutionDepthMatrixResult {
  orderSizeUsd: number;
  direction: 'buy' | 'sell';
  rows: ExecutionMatrixRow[];
  bestSymbol: string;
  worstSymbol: string;
  dispersionBps: number;
}
