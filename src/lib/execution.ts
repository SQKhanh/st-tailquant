export {
  LADDER_CLIP_STEPS,
  computeExecutionSlippageBps,
  computeHiddenCostUsd,
  interpolateImpactBps,
  recommendTwapSplits,
  formatDurationHours,
  computeRealizedHourlyVol,
} from '@/domain/execution/pacing';
export type { ExecutionPacingSummary, ExitLadderRow } from '@/domain/execution/types';
export { buildExitLadder } from '@/domain/execution/ladder';
export { analyzeTradeFlow } from '@/domain/execution/flow-derivatives';
