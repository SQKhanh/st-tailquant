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
  maxTimelineDays?: number;
  slippageMultiplier?: number; // 1x normal, 2x thin, 3x panic stress
  executionTiming?: 'close' | 'next_open';
  paramOverrides?: StrategyParamOverrides;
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
  isValid: boolean;
  reason?: string;
  splitRatioPct: number;
  isBarCount: number;
  oosBarCount: number;
  isNetReturnPct: number;
  oosNetReturnPct: number;
  isSharpeRatio: number;
  oosSharpeRatio: number;
  sharpeDegradationPct: number;
  sharpeDegradationNote?: string;
  isTradeCount?: number;
  oosTradeCount?: number;
  overfitRisk: 'LOW' | 'MODERATE' | 'HIGH_OVERFIT' | 'N_A';
}

export interface SensitivityCell {
  label: string;
  isChampion: boolean;
  fullNetReturnPct: number;
  oosNetReturnPct: number;
  oosSharpeRatio: number;
  tradeCount: number;
}

export interface ParameterSensitivitySummary {
  strategy: BacktestStrategyId;
  notApplicable?: boolean;
  notApplicableReason?: string;
  gridAxisLabel: string;
  cells: SensitivityCell[];
  positiveOosCount: number;
  medianOosReturnPct: number;
  medianOosSharpe: number;
  stabilityScorePct: number;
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
  survivorOnlyNetReturnPct: number;
  survivorshipBiasGapPct: number;
  unbiasedAssetReturnPct: number;
  survivorAssetReturnPct: number;
  assetSurvivorshipGapPct: number;
  totalCostDragUsd: number;
  totalFeeDragUsd: number;
  totalSlippageDragUsd: number;
  weightedMaxDrawdownPct: number;
  cohortMeta?: {
    activeCandidateCount: number;
    deadCandidateCount: number;
    skippedShortHistoryPools: string[];
  };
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
