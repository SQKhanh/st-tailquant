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

export interface SlippageTierPoint {
  orderUsd: number;
  inputAmountUi: number;
  expectedOutUi: number;
  jupiterOutUi: number;
  effectivePrice: number;
  referencePrice: number;
  slippageBps: number | null;
  crossVenueBasisBps?: number;
  hiddenCostUsd: number;
  jupiterPriceImpactPct: number | null;
  routeLabels: string[];
  unroutable?: boolean;
  errorReason?: string;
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

export interface RawDerivativeTicker {
  market: string;
  symbol: string;
  index_id?: string;
  price?: string | number;
  index?: number;
  basis?: number;
  funding_rate?: number;
  open_interest?: number;
  volume_24h?: number;
  contract_type?: string;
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
