export type { WalletPnlTokenStat, WalletHistoricalPnlSummary } from '../shared/types';

export interface WalletStressScenario {
  id: string;
  label: string;
  description: string;
  postShockUsd: number;
  drawdownUsd: number;
  drawdownPct: number;
  drawdownVsExitUsd: number;
  drawdownVsExitPct: number;
  thinExitHaircutUsd: number;
}

export interface WalletStressBasisPosition {
  mint?: string;
  symbol?: string;
  name?: string;
  uiAmount?: number;
  priceUsd?: number;
  valueUsd: number;
  bucket: WalletHoldingRisk['bucket'];
  betaVsSol: number;
  betaSource?: WalletHoldingRisk['betaSource'];
  poolReserveUsd: number | null;
  mintAuthorityActive?: boolean | null;
  freezeAuthorityActive?: boolean | null;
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
  rpcDegraded?: boolean;
  isExecutableAccount?: boolean;
  isEmptyWallet?: boolean;
  spoofFilteredCount?: number;
  spoofFilteredPhantomUsd?: number;
  spoofFilteredTokens?: Array<{ mint: string; symbol: string; phantomUsd: number }>;
  residualHoldingsSummary?: {
    count: number;
    totalValueUsd: number;
    estimatedHaircutUsd: number;
  };
  stressPositions?: WalletStressBasisPosition[];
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
