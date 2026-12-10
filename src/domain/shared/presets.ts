export interface PresetPool {
  address: string;
  label: string;
  pair: string;
  dex: string;
  baseMint: string;
  quoteMint: string;
  category: 'bluechip' | 'trending' | 'new_longtail';
}

export interface PresetToken {
  symbol: string;
  name: string;
  mint: string;
  decimals: number;
  defaultPool: string;
  badge: string;
}

export interface PresetWallet {
  label: string;
  address: string;
  description: string;
}

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export const PRESET_POOLS: readonly PresetPool[] = [
  {
    address: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
    label: 'SOL / USDC (Orca Whirlpool)',
    pair: 'SOL / USDC',
    dex: 'orca',
    baseMint: SOL_MINT,
    quoteMint: USDC_MINT,
    category: 'bluechip',
  },
  {
    address: '6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg',
    label: 'RAY / USDC (Raydium AMM)',
    pair: 'RAY / USDC',
    dex: 'raydium',
    baseMint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    quoteMint: USDC_MINT,
    category: 'bluechip',
  },
  {
    address: 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg',
    label: 'JUP / SOL (Meteora DLMM)',
    pair: 'JUP / SOL',
    dex: 'meteora',
    baseMint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    quoteMint: SOL_MINT,
    category: 'bluechip',
  },
  {
    address: '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
    label: 'BONK / SOL (Orca)',
    pair: 'BONK / SOL',
    dex: 'orca',
    baseMint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    quoteMint: SOL_MINT,
    category: 'bluechip',
  },
  {
    address: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx',
    label: 'WIF / SOL (Raydium)',
    pair: 'WIF / SOL',
    dex: 'raydium',
    baseMint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    quoteMint: SOL_MINT,
    category: 'bluechip',
  },
  {
    address: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
    label: 'NVDAx / USDC (RWA Raydium)',
    pair: 'NVDAx / USDC',
    dex: 'raydium-clmm',
    baseMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    quoteMint: USDC_MINT,
    category: 'bluechip',
  },
];

export const PRESET_TOKENS: readonly PresetToken[] = [
  {
    symbol: 'SOL',
    name: 'Wrapped SOL',
    mint: SOL_MINT,
    decimals: 9,
    defaultPool: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
    badge: 'Blue-Chip',
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    decimals: 6,
    defaultPool: 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg',
    badge: 'DeFi Leader',
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    decimals: 5,
    defaultPool: '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
    badge: 'High-Vol Meme',
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    decimals: 6,
    defaultPool: '6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg',
    badge: 'DEX Governance',
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    decimals: 6,
    defaultPool: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx',
    badge: 'Long-Tail Beta',
  },
  {
    symbol: 'NVDAx',
    name: 'NVIDIA xStock (RWA)',
    mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    decimals: 8,
    defaultPool: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
    badge: 'Tokenized Equity',
  },
];

export const PRESET_WALLETS: readonly PresetWallet[] = [
  {
    label: 'Jupiter v6 Authority',
    address: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
    description: 'Active router/protocol account (SOL + 30 SPL + Token-2022)',
  },
  {
    label: 'Active Whale Trader ($5M PnL)',
    address: 'AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK',
    description: 'High-volume Solana trader tracked by CoinGecko Wallet PnL ($5.03M realized)',
  },
  {
    label: 'Orca Protocol Treasury',
    address: '7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE',
    description: 'Diversified DeFi treasury (~125 SOL + 225 SPL accounts)',
  },
  {
    label: 'Pump.fun Fee Vault',
    address: 'CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM',
    description: 'High-entropy long-tail fee receiver (545+ SOL + 330 long-tail tokens)',
  },
  {
    label: 'Binance Vault (0 Swaps)',
    address: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
    description: 'Institutional exchange cold vault (~$2.4M NAV, 0 indexed DEX swaps)',
  },
  {
    label: 'Ecosystem Validator',
    address: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
    description: 'Compact Solana ecosystem account (7 SPL tokens)',
  },
];

export const DEAD_COHORT_SEED_MINTS: ReadonlyArray<{
  mint: string;
  symbol: string;
  name: string;
  cohortStatus: 'DEAD_DELISTED' | 'DRAWDOWN_COLLAPSED';
}> = [
  {
    mint: 'CVU6QRwpHz94UGyPFFehm1G1sFYRH7xDk9UhZ9RApump',
    symbol: '000',
    name: '000 Capital (CG Delisted)',
    cohortStatus: 'DEAD_DELISTED',
  },
  {
    mint: 'oxynABVJXUEc9PLNx4m1XVdiFtRhStzRXG1G6qosni1',
    symbol: '0XY',
    name: '0xy Protocol (CG Delisted)',
    cohortStatus: 'DEAD_DELISTED',
  },
  {
    mint: 'CV4mZWTaTZduedw6gV27qskqEusC5NE4wayS2G97bonk',
    symbol: 'LOONG',
    name: 'Loong (CG Delisted)',
    cohortStatus: 'DEAD_DELISTED',
  },
  {
    mint: 'Bo9jh3wsmcC2AjakLWzNmKJ3SgtZmXEcSaW7L2FAvUsU',
    symbol: 'LIBRA',
    name: 'LIBRA Collapse',
    cohortStatus: 'DRAWDOWN_COLLAPSED',
  },
];

export const DEFAULT_SOLANA_RWA_MINTS: Readonly<Record<string, string>> = {
  'nvidia-xstock': 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
  'circle-xstock': 'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1',
  'strategy-pp-variable-xstock': 'Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH',
  'microstrategy-xstock': 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ',
  'alphabet-xstock': 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
  'circle-internet-group-ondo-tokenized-stock': '6xHEyem9hmkGtVq6XGCiQUGpPsHBaoYuYdFNZa5ondo',
  'tesla-xstock': 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
  'strategy-stretch-preferred-ondo-tokenized': 'y6kSRF4i9tfMMjZziPHtQE1PeUS6bWEHTzZMFgXondo',
  'apple-xstock': 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
  'sp500-xstock': 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
};
