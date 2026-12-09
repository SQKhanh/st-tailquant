export interface WalletStressScenario {
  id: string;
  label: string;
  description: string;
  postShockUsd: number;
  drawdownUsd: number;
  drawdownPct: number;
  thinExitHaircutUsd: number;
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
