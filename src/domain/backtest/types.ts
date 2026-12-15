import type { SolanaPoolSummary } from '../shared/types';

export type BacktestStrategyId =
  | 'ema_breakout'
  | 'rsi_reversion'
  | 'donchian_breakout'
  | 'zscore_reversion'
  | 'volume_regime'
  | 'buy_and_hold';

export interface StrategyParamOverrides {
  emaFast?: number;
  emaSlow?: number;
  rsiEntry?: number;
  rsiExit?: number;
  donchianEntry?: number;
  donchianExit?: number;
  zLookback?: number;
  zEntry?: number;
  zExit?: number;
  volLookback?: number;
  volMult?: number;
  volEmaPeriod?: number;
  stopLossPct?: number;
  positionPct?: number;
}

export interface BacktestParams {
  strategy: BacktestStrategyId;
  capitalUsd: number;
  positionPct: number; // 1..100
  feeBps: number; // e.g. 25 bps per side
  stopLossPct: number; // e.g. 8%
  poolReserveUsd: number;
  timeframeSeconds?: number;
  slippageMultiplier?: number; // 1x normal, 2x thin, 3x panic stress
  executionTiming?: 'close' | 'next_open';
  paramOverrides?: StrategyParamOverrides;
}

export interface SingleRunMeta {
  requested: { timeframe: 'day' | 'hour' | 'minute'; aggregate: number; limit: number };
  actual: SingleRunMeta['requested'];
  fallback: 'daily' | 'daily-unavailable' | 'no-longer-history' | null;
  capitalUsd: number;
  positionPct: number;
  feeBps: number;
  appliedFeeBps: number;
  stopLossPct: number;
  slippageMultiplier: number;
  executionTiming: 'close' | 'next_open';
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
  profitFactor: number | null;
  tradeCount: number;
  isDistressedPool: boolean;
  liquidityAssumptionNote?: string;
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

export interface WalkForwardValidationReport {
  status: 'insufficient' | 'unavailable' | 'no-trades' | 'measured';
  availableBarCount: number | null;
  isValid: boolean; // the chronological split ran; a leg may have zero trades
  reason?: string;
  splitRatioPct: number;
  isBarCount: number;
  oosBarCount: number;
  isNetReturnPct: number | null;
  oosNetReturnPct: number | null;
  isSharpeRatio: number | null;
  oosSharpeRatio: number | null;
  sharpeDegradationPct: number | null;
  sharpeDegradationNote?: string;
  isTradeCount: number | null;
  oosTradeCount: number | null;
  overfitRisk: 'LOW' | 'MODERATE' | 'HIGH_OVERFIT' | 'N_A';
}

export interface SensitivityCell {
  label: string;
  isChampion: boolean;
  fullNetReturnPct: number;
  oosNetReturnPct: number | null;
  oosSharpeRatio: number | null;
  tradeCount: number;
}

export interface ParameterSensitivitySummary {
  strategy: BacktestStrategyId;
  notApplicable?: boolean;
  notApplicableReason?: string;
  gridAxisLabel: string;
  cells: SensitivityCell[];
  fullSampleTrialSharpes?: number[]; // calibration only when a holdout is impossible
  positiveOosCount: number | null;
  medianOosReturnPct: number | null;
  medianOosSharpe: number | null;
  stabilityScorePct: number | null;
  fragilityStatus: 'ROBUST' | 'MODERATE' | 'FRAGILE' | 'UNPROFITABLE' | 'N_A';
}

export interface BasketPoolRun {
  poolAddress: string;
  baseMint?: string;
  poolName: string;
  dex: string;
  category: NonNullable<SolanaPoolSummary['category']>;
  cohortStatus: NonNullable<SolanaPoolSummary['cohortStatus']>;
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
  survivorOnlyNetReturnPct: number | null;
  survivorshipBiasGapPct: number | null;
  unbiasedAssetReturnPct: number;
  survivorAssetReturnPct: number | null;
  assetSurvivorshipGapPct: number | null;
  totalCostDragUsd: number;
  totalFeeDragUsd: number;
  totalSlippageDragUsd: number;
  weightedMaxDrawdownPct: number;
  cohortMeta?: {
    sampledAt: string;
    oldestInputAt: string;
    stale: boolean;
    partial: boolean;
    candidateCount: number;
    customCandidates: string[];
    customPoolsRejected: string[];
    fetchFailures: string[];
    sourceFailures: string[];
    assetGapPp: number | null;
    strategyGapPp: number | null;
    matchedWindow: {
      startUtc: string;
      endUtc: string;
      count: number;
      survivors: number;
      assetGapPp: number | null;
    };
    capitalUsd: number;
    feeBps: number;
    positionPct: number;
    stopLossPct: number;
    slippageMultiplier: number;
    executionTiming: 'close' | 'next_open';
    timeframe: string;
    selection: string;
    activeCandidateCount: number;
    deadCandidateCount: number;
    skippedShortHistoryPools: string[];
  };
  diagnostics?: BasketDiagnostics;
  runs: BasketPoolRun[];
  combinedEquityCurve: Array<{
    index: number;
    iso: string;
    unbiasedNetEquity: number;
    unbiasedGrossEquity: number;
    survivorEquity: number | null;
    drawdownPct: number;
  }>;
}

export interface BasketOutlierAttribution {
  poolName: string;
  poolAddress: string;
  cohortStatus: string;
  underlyingReturnPct: number;
  gapWithoutOutlierPp: number | null;
  impactOnGapPp: number;
}

export interface BasketWindowAlignment {
  latestTimestamp: number;
  misalignedPoolCount: number;
  shortHistoryPoolCount: number;
  tinyStartPricePoolCount: number;
}

export interface BasketDiagnostics {
  hasSurvivors: boolean;
  assetGapUnit: 'pp';
  topAssetOutlier: BasketOutlierAttribution | null;
  windowAlignment: BasketWindowAlignment;
}
