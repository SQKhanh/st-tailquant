export interface OhlcvBar {
  timestamp: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SolanaPoolSummary {
  address: string;
  name: string;
  dex: string;
  baseMint: string;
  quoteMint: string;
  baseSymbol: string;
  quoteSymbol: string;
  basePriceUsd: number;
  quotePriceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  volume1hUsd: number;
  priceChange24hPct: number;
  priceChange1hPct: number;
  buys24h: number;
  sells24h: number;
  poolCreatedAt: string | null;
  feeTierBps: number;
  isAnomalyFlagged: boolean;
  anomalyReason?: string;
  category?: 'bluechip' | 'trending' | 'new_longtail' | 'delisted_dead';
  cohortStatus?: 'SURVIVOR' | 'DEAD_DELISTED' | 'DRAWDOWN_COLLAPSED';
  isInactiveSource?: boolean;
  isCustomInjected?: boolean;
}

export type BacktestStrategyId = 'ema_breakout' | 'zscore_reversion' | 'volume_regime';

export interface BacktestParams {
  strategy: BacktestStrategyId;
  capitalUsd: number;
  positionPct: number; // 1..100
  feeBps: number; // e.g. 25 bps per side
  stopLossPct: number; // e.g. 8%
  poolReserveUsd: number;
  timeframeSeconds?: number;
  slippageMultiplier?: number; // 1x normal, 2x thin, 3x panic stress
}

export interface BacktestTrade {
  id: number;
  poolAddress?: string;
  poolName?: string;
  entryTimestamp: number;
  exitTimestamp: number;
  entryIso: string;
  exitIso: string;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  grossPnlUsd: number;
  feeUsd: number;
  slippageUsd: number;
  netPnlUsd: number;
  netReturnPct: number;
  exitReason: 'signal' | 'stop_loss' | 'end_of_window';
  barsHeld: number;
}

export interface EquityPoint {
  timestamp: number;
  iso: string;
  price: number;
  grossEquity: number;
  netEquity: number;
  drawdownPct: number;
}

export interface BacktestResult {
  poolAddress: string;
  poolName: string;
  strategy: BacktestStrategyId;
  barCount: number;
  startTimestamp: number;
  endTimestamp: number;
  underlyingReturnPct: number;
  underlyingMaxDrawdownPct: number;
  grossPnlUsd: number;
  grossReturnPct: number;
  feeDragUsd: number;
  slippageDragUsd: number;
  totalCostDragUsd: number;
  netPnlUsd: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  var95Pct: number;
  cvar99Pct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  winRatePct: number;
  profitFactor: number;
  tradeCount: number;
  isDistressedPool: boolean;
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
}

export interface StrategyBenchmarkRow {
  strategy: BacktestStrategyId;
  label: string;
  grossReturnPct: number;
  costDragPct: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  var95Pct: number;
  cvar99Pct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  tradeCount: number;
  winRatePct: number;
}

export interface BasketPoolRun {
  poolAddress: string;
  poolName: string;
  dex: string;
  category: 'bluechip' | 'trending' | 'new_longtail' | 'delisted_dead';
  cohortStatus: 'SURVIVOR' | 'DEAD_DELISTED' | 'DRAWDOWN_COLLAPSED';
  isInactiveSource?: boolean;
  isCustomInjected?: boolean;
  reserveUsd: number;
  volume24hUsd: number;
  underlyingReturnPct: number;
  underlyingMaxDrawdownPct: number;
  grossReturnPct: number;
  costDragPct: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  tradeCount: number;
  isDistressed: boolean;
  result: BacktestResult;
}

export interface BasketBacktestResult {
  strategy: BacktestStrategyId;
  poolCount: number;
  survivorCount: number;
  distressedCount: number;
  deadDelistedCount: number;
  customInjectedCount?: number;
  distressedRatePct: number;
  totalInactiveSolanaTracked?: number;
  unbiasedGrossReturnPct: number;
  unbiasedNetReturnPct: number;
  survivorOnlyNetReturnPct: number;
  survivorshipBiasGapPct: number;
  unbiasedAssetReturnPct: number;
  survivorAssetReturnPct: number;
  assetSurvivorshipGapPct: number;
  totalCostDragUsd: number;
  totalFeeDragUsd: number;
  totalSlippageDragUsd: number;
  weightedMaxDrawdownPct: number;
  runs: BasketPoolRun[];
  combinedEquityCurve: Array<{
    index: number;
    iso: string;
    unbiasedNetEquity: number;
    unbiasedGrossEquity: number;
    survivorEquity: number;
    drawdownPct: number;
  }>;
}

export interface IlCurvePoint {
  priceRatio: number;
  cpmmIlPct: number;
  clmmIlPct: number;
  hodlReturnPct: number;
  cpmmTotalVsInitialPct: number;
  clmmTotalVsInitialPct: number;
}

export interface LpPoolEvaluation {
  poolAddress: string;
  poolName: string;
  dex: string;
  feeTierBps: number;
  reserveUsd: number;
  volume24hUsd: number;
  isAnomalyFlagged: boolean;
  anomalyReason?: string;
  fullRangeFeeAprPct: number;
  clmmEfficiencyMultiplier: number;
  timeInRangeProbPct: number;
  effectiveRangeFeeAprPct: number;
  expectedFeeReturnHorizonPct: number;
  expectedCpmmIlHorizonPct: number;
  expectedClmmIlHorizonPct: number;
  netCpmmEdgeVsHodlPct: number;
  netClmmEdgeVsHodlPct: number;
  rebalanceDragPct: number;
  netClmmEdgeAfterRebalancePct: number;
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  outOfRangeProbPct: number;
  projectedNetUsd: number;
  actualDailyTurnoverPct: number;
  breakevenDailyTurnoverPct: number;
}

export interface WhaleHolderSummary {
  top1Pct: number;
  top10Pct: number;
  holders: Array<{
    rank: number;
    address: string;
    label: string | null;
    percentage: number;
    valueUsd: number;
  }>;
}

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

export interface WalletStressScenario {
  id: string;
  label: string;
  description: string;
  postShockUsd: number;
  drawdownUsd: number;
  drawdownPct: number;
  thinExitHaircutUsd: number;
}

export interface SlippageTierPoint {
  orderUsd: number;
  inputAmountUi: number;
  expectedOutUi: number;
  jupiterOutUi: number;
  effectivePrice: number;
  referencePrice: number;
  slippageBps: number; // Size-induced market impact vs $100 Jupiter baseline
  crossVenueBasisBps?: number; // Jupiter vs CoinGecko spot spread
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
  orderFlowImbalance: number; // -1 to +1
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
}

export interface WalletHoldingRisk {
  mint: string;
  symbol: string;
  name: string;
  uiAmount: number;
  priceUsd: number;
  valueUsd: number;
  weightPct: number;
  bucket: 'SOL' | 'STABLE' | 'RWA' | 'LONG_TAIL';
  betaVsSol: number;
  betaSource: '30d_ohlcv' | 'structural' | 'fallback';
  poolReserveUsd: number | null;
  exitImpactPct: number | null;
  liquidityFlag: 'DEEP' | 'MODERATE' | 'THIN_EXIT' | 'SETTLEMENT' | 'UNPRICED';
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
}

export interface WalletPnlTokenStat {
  network: string;
  address: string;
  symbol: string;
  name: string;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  avgBuyPriceUsd: number | null;
  avgSellPriceUsd: number | null;
  buyCount: number;
  sellCount: number;
  totalBuyUsd: number;
  totalSellUsd: number;
}

export interface WalletHistoricalPnlSummary {
  walletAddress: string;
  totalRealizedPnlUsd: number;
  totalUnrealizedPnlUsd: number;
  totalTokensTraded: number;
  tokenStats: WalletPnlTokenStat[];
}

export interface WalletRiskReport {
  address: string;
  solBalance: number;
  totalValueUsd: number;
  trueExitValueUsd: number;
  estimatedExitHaircutUsd: number;
  pricedTokenCount: number;
  unpricedTokenCount: number;
  totalTokenAccounts?: number;
  cgBalancesMerged?: boolean;
  spoofFilteredCount?: number;
  spoofFilteredPhantomUsd?: number;
  spoofFilteredTokens?: Array<{ mint: string; symbol: string; phantomUsd: number }>;
  hhiIndex: number; // 0..10000
  portfolioBetaVsSol: number;
  measuredBetaCoveragePct: number;
  concentrationRegime: 'DIVERSIFIED' | 'MODERATE' | 'CONCENTRATED' | 'CRITICAL';
  buckets: {
    solPct: number;
    stablePct: number;
    rwaPct: number;
    longTailPct: number;
  };
  thinExitCount: number;
  holdings: WalletHoldingRisk[];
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
