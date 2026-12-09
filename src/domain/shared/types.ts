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
