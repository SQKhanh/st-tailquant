export { sortAndCleanOhlcv, estimatePeriodsPerYear } from '@/domain/shared/ohlcv';
export {
  computeDynamicSlippageBps,
  computeTailRiskMetrics,
  computeUnderlyingDrawdownPct,
} from '@/domain/backtest/friction';
export { runBacktest, compareAllStrategies } from '@/domain/backtest/engine';
export { runWalkForwardValidation, runParameterSensitivityGrid } from '@/domain/backtest/validation';
export { classifyCohortPool, runBasketBacktest } from '@/domain/backtest/basket';
