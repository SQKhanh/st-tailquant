import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_TOKENS, SOL_MINT } from '@/domain/shared/presets';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';

const mocks = vi.hoisted(() => ({
  getBatchSolanaTokenPrices: vi.fn(),
  getDerivativesTickers: vi.fn(),
  getExpandedPerpDerivativesTickers: vi.fn(),
  getFreshSolSpotUsd: vi.fn(),
  getPoolDetails: vi.fn(),
  getPoolOhlcv: vi.fn(),
  getPoolTrades: vi.fn(),
  getSolanaPoolsDiscovery: vi.fn(),
  getTokenizedStocksBoard: vi.fn(),
  getTokenPools: vi.fn(),
  auditJupiterSlippageCurve: vi.fn(),
  getTokenMintAuthorities: vi.fn(),
}));

vi.mock('@/adapters/coingecko', () => ({
  getBatchSolanaTokenPrices: mocks.getBatchSolanaTokenPrices,
  getDerivativesTickers: mocks.getDerivativesTickers,
  getExpandedPerpDerivativesTickers: mocks.getExpandedPerpDerivativesTickers,
  getFreshSolSpotUsd: mocks.getFreshSolSpotUsd,
  getPoolDetails: mocks.getPoolDetails,
  getPoolOhlcv: mocks.getPoolOhlcv,
  getPoolTrades: mocks.getPoolTrades,
  getSolanaPoolsDiscovery: mocks.getSolanaPoolsDiscovery,
  getTokenizedStocksBoard: mocks.getTokenizedStocksBoard,
  getTokenPools: mocks.getTokenPools,
}));

vi.mock('@/adapters/jupiter', () => ({
  auditJupiterSlippageCurve: mocks.auditJupiterSlippageCurve,
}));

vi.mock('@/adapters/solana-rpc', () => ({
  getTokenMintAuthorities: mocks.getTokenMintAuthorities,
}));

import { runExecutionService } from './execution.service';
import { resolveMatrixPoolDepth } from './matrix.service';

const JUP_MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';

function wrap<T>(data: T) {
  return {
    data,
    cached: false,
    stale: false,
    fetchedAt: Date.now(),
    ageSeconds: 0,
  };
}

function makePool(overrides: Partial<SolanaPoolSummary> = {}): SolanaPoolSummary {
  return {
    address: 'C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg',
    name: 'JUP / SOL',
    dex: 'meteora',
    baseMint: JUP_MINT,
    quoteMint: SOL_MINT,
    baseSymbol: 'JUP',
    quoteSymbol: 'SOL',
    basePriceUsd: 0.205,
    quotePriceUsd: 62.0,
    reserveUsd: 2_500_000,
    volume24hUsd: 900_000,
    volume1hUsd: 40_000,
    priceChange24hPct: -1.2,
    priceChange1hPct: 0.1,
    buys24h: 220,
    sells24h: 190,
    poolCreatedAt: null,
    feeTierBps: 25,
    isAnomalyFlagged: false,
    category: 'bluechip',
    ...overrides,
  };
}

function makeBars(count: number, px = 0.205): OhlcvBar[] {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: 1_795_000_000 + i * 3_600,
    open: px,
    high: px * 1.01,
    low: px * 0.99,
    close: px,
    volume: 50_000,
  }));
}

describe('Services: TailQuant v9.1 Regression Locks (Basis Guard & Matrix Pool Fallback)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('[BLOCKER #1] runExecutionService on JUP ($0.20) uses SOL benchmark spot ($62), never +3,026,589 bps', async () => {
    const jupPool = makePool();
    mocks.getBatchSolanaTokenPrices.mockResolvedValue(
      wrap({
        [JUP_MINT]: { priceUsd: 0.205, marketCapUsd: 2e8, volume24hUsd: 8e6, change24hPct: -1 },
        [SOL_MINT]: { priceUsd: 62.0, marketCapUsd: 3e10, volume24hUsd: 2e9, change24hPct: 1 },
      })
    );
    mocks.getTokenPools.mockResolvedValue(wrap([jupPool]));
    mocks.getPoolDetails.mockResolvedValue(wrap(jupPool));
    mocks.getTokenMintAuthorities.mockResolvedValue({
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      decimals: 6,
    });
    mocks.auditJupiterSlippageCurve.mockResolvedValue(
      wrap({
        points: [
          {
            orderUsd: 100,
            inputAmountUi: 100,
            expectedOutUi: 487.8,
            jupiterOutUi: 487.2,
            effectivePrice: 0.2053,
            referencePrice: 0.205,
            slippageBps: 11,
            crossVenueBasisBps: 14,
            hiddenCostUsd: 0.11,
            jupiterPriceImpactPct: 0.08,
            routeLabels: ['Meteora DLMM'],
          },
          {
            orderUsd: 1000,
            inputAmountUi: 1000,
            expectedOutUi: 4878,
            jupiterOutUi: 4862,
            effectivePrice: 0.2057,
            referencePrice: 0.205,
            slippageBps: 19,
            crossVenueBasisBps: 34,
            hiddenCostUsd: 1.9,
            jupiterPriceImpactPct: 0.14,
            routeLabels: ['Meteora DLMM'],
          },
        ],
        baselineJupiterPriceUsd: 0.2053,
        crossVenueBasisBps: 14,
      })
    );
    mocks.getPoolTrades.mockResolvedValue(wrap([]));
    mocks.getPoolOhlcv.mockResolvedValue(wrap(makeBars(72)));
    const solPerps = [
      {
        market: 'Bitget Futures',
        symbol: 'SOLUSDT',
        price: 62.12,
        index: 62.0,
        funding_rate: 0.00012,
        open_interest: 120_000_000,
        volume_24h: 450_000_000,
        contract_type: 'perpetual',
      },
    ];
    mocks.getDerivativesTickers.mockResolvedValue(wrap(solPerps));
    mocks.getExpandedPerpDerivativesTickers.mockResolvedValue(solPerps);
    mocks.getFreshSolSpotUsd.mockResolvedValue(
      wrap({ priceUsd: 62.0, source: 'coingecko:/simple/price', updatedAtMs: Date.now() })
    );
    mocks.getTokenizedStocksBoard.mockResolvedValue(wrap([]));

    const res = await runExecutionService({ mint: JUP_MINT, orderUsd: 1000 });
    expect(res.derivatives).not.toBeNull();
    expect(res.derivatives!.isSolanaBenchmark).toBe(true);
    expect(res.derivatives!.requestedSymbol).toBe('JUP');
    expect(res.derivatives!.solanaDexSpotUsd).toBeCloseTo(62.0, 4);
    expect(Math.abs(res.derivatives!.avgDexBasisBps)).toBeLessThan(100);
  });

  it('[MAJOR #1] resolveMatrixPoolDepth falls back to clean getTokenPools TVL when primary pool lookup fails or returns $0', async () => {
    const solPreset = PRESET_TOKENS[0];
    mocks.getPoolDetails.mockRejectedValue(new Error('Upstream timeout on primary pool'));
    mocks.getTokenPools.mockResolvedValue(
      wrap([
        makePool({
          address: 'CleanSolUsdcOrcaPool111111111111111111111111',
          name: 'SOL / USDC',
          baseMint: SOL_MINT,
          baseSymbol: 'SOL',
          quoteSymbol: 'USDC',
          basePriceUsd: 62.0,
          quotePriceUsd: 1.0,
          reserveUsd: 14_700_000,
          volume24hUsd: 28_000_000,
          isAnomalyFlagged: false,
        }),
      ])
    );
    mocks.getSolanaPoolsDiscovery.mockResolvedValue(wrap([]));

    const resolved = await resolveMatrixPoolDepth(solPreset);
    expect(resolved.reserveUsd).toBe(14_700_000);
    expect(resolved.volume24hUsd).toBe(28_000_000);
    expect(resolved.poolAddress).toBe('CleanSolUsdcOrcaPool111111111111111111111111');
  });
});
