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
  activeFeeShareMultiplier?: number;
  timeInRangeProbPct: number;
  effectiveRangeFeeAprPct: number;
  expectedFeeReturnHorizonPct: number;
  expectedCpmmIlHorizonPct: number;
  expectedClmmIlHorizonPct: number;
  expectedLvrCostPct: number;
  netCpmmEdgeVsHodlPct: number;
  netClmmEdgeVsHodlPct: number;
  rebalanceDragPct: number;
  netClmmEdgeAfterRebalancePct: number;
  netClmmEdgeAfterLvrPct: number;
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  terminalOutOfRangeProbPct: number;
  firstPassageTouchProbPct: number;
  outOfRangeProbPct: number;
  projectedNetUsd: number;
  actualDailyTurnoverPct: number;
  breakevenDailyTurnoverPct: number;
  pairAnnualVolPct?: number;
}
