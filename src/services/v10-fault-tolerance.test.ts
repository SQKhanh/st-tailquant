import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESET_POOLS, PRESET_TOKENS, SOL_MINT, USDC_MINT } from '@/domain/shared/presets';
import type { OhlcvBar, SolanaPoolSummary } from '@/domain/shared/types';

const mocks = vi.hoisted(() => ({
  fetchWalletRawHoldings: vi.fn(),
  getBatchMintAuthorities: vi.fn(),
  getTokenMintAuthorities: vi.fn(),
  getWalletAnalystBalances: vi.fn(),
  getWalletAnalystPnl: vi.fn(),
  getBatchSolanaTokenPrices: vi.fn(),
  getFreshSolSpotUsd: vi.fn(),
  getPoolDetails: vi.fn(),
  getPoolOhlcv: vi.fn(),
  getPoolsMulti: vi.fn(),
  getSolanaPoolsDiscovery: vi.fn(),
  getTokenMetadataBatch: vi.fn(),
  getTokenPools: vi.fn(),
  getTokenTopHolders: vi.fn(),
  getDerivativesTickers: vi.fn(),
  getExpandedPerpDerivativesTickers: vi.fn(),
  getTokenOhlcv: vi.fn(),
  getWalletSolanaTrades: vi.fn(),
  auditJupiterSlippageCurve: vi.fn(),
  fetchJupiterQuote: vi.fn(),
  fetchJupiterUnsignedSwapTx: vi.fn(),
  pingCoinGecko: vi.fn(),
  pingJupiter: vi.fn(),
  pingSolanaRpc: vi.fn(),
}));

vi.mock('@/adapters/solana-rpc', () => ({
  fetchWalletRawHoldings: mocks.fetchWalletRawHoldings,
  getBatchMintAuthorities: mocks.getBatchMintAuthorities,
  getTokenMintAuthorities: mocks.getTokenMintAuthorities,
  pingSolanaRpc: mocks.pingSolanaRpc,
}));

vi.mock('@/adapters/coingecko', () => ({
  getWalletAnalystBalances: mocks.getWalletAnalystBalances,
  getWalletAnalystPnl: mocks.getWalletAnalystPnl,
  getBatchSolanaTokenPrices: mocks.getBatchSolanaTokenPrices,
  getFreshSolSpotUsd: mocks.getFreshSolSpotUsd,
  getPoolDetails: mocks.getPoolDetails,
  getPoolOhlcv: mocks.getPoolOhlcv,
  getPoolsMulti: mocks.getPoolsMulti,
  getSolanaPoolsDiscovery: mocks.getSolanaPoolsDiscovery,
  getTokenMetadataBatch: mocks.getTokenMetadataBatch,
  getTokenPools: mocks.getTokenPools,
  getTokenTopHolders: mocks.getTokenTopHolders,
  getDerivativesTickers: mocks.getDerivativesTickers,
  getExpandedPerpDerivativesTickers: mocks.getExpandedPerpDerivativesTickers,
  getTokenOhlcv: mocks.getTokenOhlcv,
  getWalletSolanaTrades: mocks.getWalletSolanaTrades,
  pingCoinGecko: mocks.pingCoinGecko,
}));

vi.mock('@/adapters/jupiter', () => ({
  auditJupiterSlippageCurve: mocks.auditJupiterSlippageCurve,
  fetchJupiterQuote: mocks.fetchJupiterQuote,
  fetchJupiterUnsignedSwapTx: mocks.fetchJupiterUnsignedSwapTx,
  pingJupiter: mocks.pingJupiter,
}));

import { buildBlinkPostPayload, resolvePublicActionOrigin } from './blink.service';
import { runCashAndCarryService } from './carry.service';
import { runCorrelationService } from './correlation.service';
import { getSystemHealthReport } from './health.service';
import { runLpService, selectCanonicalPoolsForMint } from './lp.service';
import { resolveMatrixPoolDepth, runExecutionMatrixService } from './matrix.service';
import { ServiceHttpError } from './telemetry';
import { runWalletAuditService } from './wallet-audit.service';
import { runWalletForensicsService } from './wallet-forensics.service';
import { runWalletRollupService } from './wallet-rollup.service';

function wrap<T>(data: T) {
  return { data, cached: false, stale: false, fetchedAt: Date.now(), ageSeconds: 0 };
}

function makeBars(count: number, base = 60): OhlcvBar[] {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: 1_785_000_000 + i * 86_400,
    open: base * (1 + Math.sin(i / 3) * 0.02),
    high: base * 1.04,
    low: base * 0.96,
    close: base * (1 + Math.cos(i / 4) * 0.03),
    volume: 500_000,
  }));
}

function makePool(address: string, overrides: Partial<SolanaPoolSummary> = {}): SolanaPoolSummary {
  return {
    address,
    name: 'SOL / USDC',
    dex: 'orca_clmm',
    baseMint: SOL_MINT,
    quoteMint: USDC_MINT,
    baseSymbol: 'SOL',
    quoteSymbol: 'USDC',
    basePriceUsd: 62,
    quotePriceUsd: 1,
    reserveUsd: 10_000_000,
    volume24hUsd: 20_000_000,
    volume1hUsd: 900_000,
    priceChange24hPct: 1,
    priceChange1hPct: 0.1,
    buys24h: 1000,
    sells24h: 950,
    poolCreatedAt: null,
    feeTierBps: 4,
    isAnomalyFlagged: false,
    ...overrides,
  };
}

describe('Services: TailQuant v10.0 Fault Tolerance, Validation & Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('degrades gracefully when Solana RPC fails by falling back to CoinGecko wallet balances with rpcDegraded=true', async () => {
    const validAddr = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';
    mocks.fetchWalletRawHoldings.mockRejectedValue(new Error('429 RPC timeout'));
    mocks.getWalletAnalystBalances.mockResolvedValue(
      wrap({
        totalValueUsd: 6_200,
        balances: [
          { mint: SOL_MINT, symbol: 'SOL', name: 'Solana', amount: 100, priceUsd: 62, valueUsd: 6200 },
        ],
      })
    );
    mocks.getFreshSolSpotUsd.mockResolvedValue(wrap({ priceUsd: 62, source: 'cg', updatedAtMs: Date.now() }));
    mocks.getPoolDetails.mockResolvedValue(wrap(makePool(PRESET_POOLS[0].address)));
    mocks.getBatchSolanaTokenPrices.mockResolvedValue({});
    mocks.getTokenMetadataBatch.mockResolvedValue({});
    mocks.getBatchMintAuthorities.mockResolvedValue({});
    mocks.getWalletAnalystPnl.mockResolvedValue(null);

    const res = await runWalletAuditService(validAddr);
    expect(res.coverage.status).toBe('partial');
    if (!res.report) throw new Error('Missing observed balance');
    expect(res.report.rpcDegraded).toBe(true);
    expect(res.report.totalValueUsd).toBeGreaterThanOrEqual(6_200);
    expect(res.report.solBalance).toBe(100);
  });

  it('blocks USDC self-swap (400), missing Jupiter swapTx (502), and forged Host header on Blinks', async () => {
    const validWallet = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';

    await expect(buildBlinkPostPayload(USDC_MINT, '100', validWallet)).rejects.toMatchObject({
      status: 400,
    });

    mocks.getTokenMetadataBatch.mockResolvedValue({});
    mocks.getPoolDetails.mockResolvedValue(wrap(makePool(PRESET_POOLS[0].address)));
    mocks.fetchJupiterQuote.mockResolvedValue({ outAmount: '1600000000' });
    mocks.fetchJupiterUnsignedSwapTx.mockResolvedValue(null);

    await expect(buildBlinkPostPayload(SOL_MINT, '100', validWallet)).rejects.toMatchObject({
      status: 502,
    });

    const fakeReq = { headers: new Headers({ host: 'evil.attacker.com' }) };
    const safeOrigin = resolvePublicActionOrigin(fakeReq, 'https://evil.attacker.com/api/actions/quote/x');
    expect(safeOrigin).not.toContain('evil.attacker.com');
    expect(safeOrigin.startsWith('https://')).toBe(true);
  });

  it('validates LP range/capital strictly and ensures Tab 2 canonical pool parity', async () => {
    await expect(runLpService({ lower: '1.5', upper: '0.8' })).rejects.toBeInstanceOf(ServiceHttpError);
    await expect(runLpService({ capital: '-50' })).rejects.toMatchObject({ status: 400 });

    const spoofPool = makePool('Spoof11111111111111111111111111111111111111', {
      reserveUsd: 50_000_000,
      isAnomalyFlagged: true,
    });
    const canonPool = makePool(PRESET_POOLS[0].address, { reserveUsd: 12_000_000 });
    const otherPool = makePool('OtherPool1111111111111111111111111111111111', {
      reserveUsd: 18_000_000,
    });

    const ordered = selectCanonicalPoolsForMint(SOL_MINT, [spoofPool, otherPool, canonPool], 8);
    expect(ordered[0].address).toBe(PRESET_POOLS[0].address);
    expect(ordered.some((p) => p.isAnomalyFlagged)).toBe(false);
  });

  it('deduplicates float lookback parameters (30.0001 -> 30) inside correlation cache keys', async () => {
    mocks.getPoolOhlcv.mockResolvedValue(wrap(makeBars(35)));
    mocks.getTokenOhlcv.mockResolvedValue(wrap(makeBars(35)));

    const first = await runCorrelationService({ days: '30.0001' });
    const callsAfterFirst = mocks.getPoolOhlcv.mock.calls.length + mocks.getTokenOhlcv.mock.calls.length;
    const second = await runCorrelationService({ days: '30' });
    const callsAfterSecond = mocks.getPoolOhlcv.mock.calls.length + mocks.getTokenOhlcv.mock.calls.length;

    expect(first.days).toBe(30);
    expect(second.cached).toBe(true);
    expect(callsAfterSecond).toBe(callsAfterFirst);
  });

  it('[TQ-V10-01] never caches degraded !ok (503) health snapshots so upstream recovery returns 200 OK immediately', async () => {
    mocks.pingSolanaRpc.mockResolvedValue({ ok: true, slot: 999999 });
    mocks.pingJupiter.mockResolvedValue({ ok: true, solOutUsdc: 61 });
    mocks.pingCoinGecko.mockResolvedValueOnce({ ok: false, tier: 'pro', status: 503 });

    const degraded = await getSystemHealthReport();
    expect(degraded.ok).toBe(false);
    expect(degraded.version).toBe('13.2.0');

    mocks.pingCoinGecko.mockResolvedValueOnce({ ok: true, tier: 'pro', status: 200 });
    const recovered = await getSystemHealthReport();
    expect(recovered.ok).toBe(true);
    expect(recovered.cached).toBe(false);
  });

  it('v10.2: shares unified lp:report:v1 TTL cache between /api/lp and /api/brief', async () => {
    const canon = makePool(PRESET_POOLS[0].address, { reserveUsd: 14_000_000, volume24hUsd: 25_000_000 });
    mocks.getTokenPools.mockResolvedValue(wrap([canon]));
    mocks.getPoolDetails.mockResolvedValue(wrap(canon));
    mocks.getPoolOhlcv.mockResolvedValue(wrap(makeBars(72)));
    mocks.getTokenTopHolders.mockResolvedValue(wrap({ top10Pct: 59, top1Pct: 30, holderCount: 100 }));
    mocks.getDerivativesTickers.mockResolvedValue(wrap([]));

    const first = await runLpService({ mint: SOL_MINT, capital: 10_000, lower: 0.8, upper: 1.25 });
    const callsAfterFirst = mocks.getPoolOhlcv.mock.calls.length;
    const second = await runLpService({ mint: SOL_MINT, capital: 10_000, lower: 0.8, upper: 1.25 });
    const callsAfterSecond = mocks.getPoolOhlcv.mock.calls.length;

    expect(second.cached).toBe(true);
    expect(callsAfterSecond).toBe(callsAfterFirst);
    expect(second.evaluations[0].effectiveRangeFeeAprPct).toBe(
      first.evaluations[0].effectiveRangeFeeAprPct
    );
  });

  it('v11.0: requests token pair-ratio OHLCV in LP service, syncs Native+WSOL SOL balance & isExecutableAccount in wallet service', async () => {
    const canon = makePool(PRESET_POOLS[0].address, { reserveUsd: 14_000_000, volume24hUsd: 25_000_000 });
    mocks.getTokenPools.mockResolvedValue(wrap([canon]));
    mocks.getPoolDetails.mockResolvedValue(wrap(canon));
    mocks.getPoolOhlcv.mockResolvedValue(wrap(makeBars(72)));
    mocks.getTokenTopHolders.mockResolvedValue(wrap({ top10Pct: 50, top1Pct: 20, holderCount: 50 }));
    mocks.getDerivativesTickers.mockResolvedValue(wrap([]));

    await runLpService({ mint: SOL_MINT, capital: 15_000, lower: 0.75, upper: 1.3 });
    expect(mocks.getPoolOhlcv).toHaveBeenCalledWith(
      PRESET_POOLS[0].address,
      'hour',
      1,
      720,
      undefined,
      'token'
    );

    mocks.fetchWalletRawHoldings.mockResolvedValueOnce({
      rpc: { native: true, spl: true, token2022: true },
      solBalance: 12.5,
      isExecutableAccount: true,
      accounts: [
        {
          account: {
            data: { parsed: { info: { mint: SOL_MINT, tokenAmount: { uiAmount: 7.5, decimals: 9 } } } },
          },
        },
      ],
    });
    mocks.getWalletAnalystBalances.mockResolvedValueOnce(wrap({ totalValueUsd: 1200, balances: [] }));
    mocks.getWalletAnalystPnl.mockResolvedValueOnce(wrap(null));
    mocks.getFreshSolSpotUsd.mockResolvedValueOnce(wrap({ priceUsd: 60 }));
    mocks.getPoolDetails.mockResolvedValueOnce(wrap(canon));
    mocks.getBatchSolanaTokenPrices.mockResolvedValueOnce({ [SOL_MINT]: { priceUsd: 60, volume24hUsd: 1_000_000 } });
    mocks.getTokenMetadataBatch.mockResolvedValueOnce({});
    mocks.getBatchMintAuthorities.mockResolvedValueOnce({});

    const walletRes = await runWalletAuditService('11111111111111111111111111111111');
    if (!walletRes.report) throw new Error('Missing observed balance');
    expect(walletRes.report.solBalance).toBeCloseTo(20.0, 4);
    expect(walletRes.report.isExecutableAccount).toBe(true);
  });

  it('skips Jupiter if none of the benchmark references can be verified', async () => {
    mocks.getBatchSolanaTokenPrices.mockResolvedValue({});
    mocks.getFreshSolSpotUsd.mockRejectedValue(new Error('unavailable'));
    mocks.getPoolDetails.mockResolvedValue(wrap(makePool('other', { baseMint: 'other', quoteMint: 'other' })));
    mocks.getPoolOhlcv.mockResolvedValue(wrap([]));
    const result = await runExecutionMatrixService({ sizeUsd: 43210, direction: 'sell' });
    expect(mocks.auditJupiterSlippageCurve).not.toHaveBeenCalled();
    expect(result.matrix.rows).toHaveLength(5);
    for (const row of result.matrix.rows) {
      expect(row.referencePriceUsd).toBeNull();
      expect(row.unavailableReason).toBe('Reference unavailable');
      expect([row.status,row.fillabilityTier]).toEqual(['UNAVAILABLE','NOT_MEASURED']);
    }
  });

  it('keeps all rows and allows independent slots when one reference feed hangs', async () => {
    const never = new Promise(() => {});
    const ref = Object.fromEntries(PRESET_TOKENS.map(t => [t.mint, { priceUsd: 1 }]));
    mocks.getPoolDetails.mockResolvedValue(wrap(makePool('primary')));
    mocks.getPoolOhlcv.mockResolvedValue(wrap([]));
    for (const [size, expected] of [[100, 4], [101, 1], [102, 0]]) {
      const timeout = new AbortController();
      const clock = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
      try {
        mocks.getBatchSolanaTokenPrices.mockResolvedValue(size === 100 ? ref : never);
        mocks.getFreshSolSpotUsd.mockResolvedValue(size === 101 ? wrap({ priceUsd: 1 }) : never);
        mocks.auditJupiterSlippageCurve.mockClear().mockResolvedValue(wrap({ crossVenueBasisBps: 0,
          points: [{ orderUsd: size, slippageBps: 10, routeLabels: [] }] }));
        const result = runExecutionMatrixService({ sizeUsd: size });
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(clock).toHaveBeenCalledWith(8800);
        expect(mocks.auditJupiterSlippageCurve).toHaveBeenCalledTimes(expected);
        timeout.abort();
        const { matrix } = await result;
        expect(matrix.rows).toHaveLength(5);
        expect(matrix.rows.filter(r => r.unavailableReason === 'Timed out')).toHaveLength(5 - expected);
      } finally {
        timeout.abort();
        clock.mockRestore();
      }
    }
  });

  it('TQ-V11-REG-02: /api/execution/matrix enforces total <= 8.8s fan-out ceiling when both wave1 and wave2 hang 6s on Jupiter', async () => {
    const canon = makePool(PRESET_POOLS[0].address, { reserveUsd: 14_000_000, volume24hUsd: 25_000_000 });
    mocks.getBatchSolanaTokenPrices.mockResolvedValue(Object.fromEntries(
      PRESET_TOKENS.map(t => [t.mint, { priceUsd: 60, volume24hUsd: 1_000_000 }])
    ));
    mocks.getFreshSolSpotUsd.mockResolvedValue(wrap({ priceUsd: 60 }));
    mocks.getPoolDetails.mockResolvedValue(wrap(canon));
    mocks.getPoolOhlcv.mockResolvedValue(wrap(makeBars(24)));
    mocks.getTokenPools.mockResolvedValue(wrap([canon]));
    mocks.getSolanaPoolsDiscovery.mockResolvedValue(wrap({ bluechips: [canon], trending: [], microLongTail: [] }));
    mocks.auditJupiterSlippageCurve.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve(wrap({ crossVenueBasisBps: 0, points: [] })),
            6_050
          )
        )
    );

    const startedAt = Date.now();
    const res = await runExecutionMatrixService({ sizeUsd: 55_555, direction: 'buy' });
    const elapsedMs = Date.now() - startedAt;

    expect(elapsedMs).toBeLessThan(9_000);
    expect(res.matrix.rows).toHaveLength(5);
    expect(res.matrix.rows.filter(r => r.unavailableReason === 'Timed out')).toHaveLength(2);
  }, 15_000);

  it('v12.0: resolveMatrixPoolDepth forwards AbortSignal & runWalletForensicsService handles zero swaps + <= 8.8s ceiling', async () => {
    const canon = makePool(PRESET_POOLS[0].address, { reserveUsd: 14_000_000, volume24hUsd: 25_000_000 });
    const ac = new AbortController();
    mocks.getPoolDetails.mockResolvedValueOnce(wrap(canon));
    const uniqueToken = { ...PRESET_TOKENS[0], mint: 'So11111111111111111111111111111111111111119' };
    await resolveMatrixPoolDepth(uniqueToken, ac.signal);
    expect(mocks.getPoolDetails).toHaveBeenCalledWith(uniqueToken.defaultPool, ac.signal);

    mocks.getWalletSolanaTrades.mockResolvedValueOnce(wrap([]));
    const zeroSwapRes = await runWalletForensicsService('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
    expect(zeroSwapRes.report.hasNoSwaps).toBe(true);
    expect(zeroSwapRes.report.zeroReason).toBe('No Indexed DEX Swap History');

    mocks.getWalletSolanaTrades.mockResolvedValueOnce(
      wrap([
        {
          txHash: 'slow-tx',
          blockTimestamp: '2026-12-10T13:35:00Z',
          timestampSec: 1_796_909_700,
          poolAddress: canon.address,
          poolDex: 'orca',
          kind: 'buy',
          fromTokenAddress: USDC_MINT,
          toTokenAddress: SOL_MINT,
          fromAmount: 1000,
          toAmount: 16,
          priceFromUsd: 1,
          priceToUsd: 62.5,
          volumeUsd: 1000,
          isAnomalous: false,
        },
      ])
    );
    mocks.getPoolsMulti.mockResolvedValueOnce({ [canon.address]: canon });
    mocks.getPoolOhlcv.mockImplementation(() => new Promise(() => {}));

    const t0 = Date.now();
    const slowRes = await runWalletForensicsService('AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK');
    expect(Date.now() - t0).toBeLessThan(9_200);
    expect(slowRes.report.hasNoSwaps).toBe(false);
    expect(slowRes.report.totalRealizedVolumeUsd).toBe(1000);
  }, 15_000);

  it('v12.1: runCashAndCarryService & runWalletRollupService enforce input bounds, UNROUTABLE quarantine & mint-level dedup', async () => {
    await expect(runCashAndCarryService({ sizeUsd: 50 })).rejects.toThrow(ServiceHttpError);
    await expect(runWalletRollupService(['invalid-addr'])).rejects.toThrow(ServiceHttpError);

    mocks.getBatchSolanaTokenPrices.mockResolvedValueOnce({
      [SOL_MINT]: { priceUsd: 60 },
      cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { priceUsd: 48000 },
    });
    mocks.getFreshSolSpotUsd.mockResolvedValueOnce(wrap({ priceUsd: 60, source: 'cg', updatedAtMs: Date.now() }));
    mocks.getExpandedPerpDerivativesTickers.mockResolvedValueOnce([
      {
        market: 'Binance (Futures)',
        symbol: 'SOLUSDT',
        contract_type: 'perpetual',
        price: '60',
        index: 60,
        funding_rate: 0.02, // +21.9% ann
        open_interest: 150_000_000,
      },
      {
        market: 'Binance (Futures)',
        symbol: 'BTCUSDT',
        contract_type: 'perpetual',
        price: '48000',
        index: 48000,
        funding_rate: -0.004,
        open_interest: 500_000_000,
      },
    ]);
    mocks.fetchJupiterQuote.mockImplementation(async (inMint: string, outMint: string) => {
      if (inMint === SOL_MINT || outMint === SOL_MINT) {
        return inMint === USDC_MINT
          ? { outAmount: String(Math.round((25_000 / 60.05) * 1e9)), routePlan: [{ swapInfo: { label: 'Orca' } }] }
          : { outAmount: String(Math.round(24_970 * 1e6)), routePlan: [{ swapInfo: { label: 'Orca' } }] };
      }
      throw new Error('Route exhausted');
    });

    const carryRes = await runCashAndCarryService({ sizeUsd: 25_000, perpTakerBps: 10 });
    expect(carryRes.scan.bestCarrySymbol).toBe('SOL');
    const solRow = carryRes.scan.rows.find((r) => r.symbol === 'SOL');
    expect(solRow?.status).toBe('POSITIVE_CARRY');
    expect(solRow?.breakEvenHoldingDays).toBeGreaterThan(0);
    const btcRow = carryRes.scan.rows.find((r) => r.symbol === 'cbBTC');
    expect(btcRow?.status).toBe('UNROUTABLE');

    // Wallet rollup dedups identical addresses & rejects past 3
    mocks.fetchWalletRawHoldings.mockResolvedValue({
      rpc: { native: true, spl: true, token2022: true },
      solBalance: 10,
      isExecutableAccount: false,
      accounts: [],
    });
    mocks.getWalletAnalystBalances.mockResolvedValue(wrap({ totalValueUsd: 0, balances: [] }));
    mocks.getFreshSolSpotUsd.mockResolvedValue(wrap({ priceUsd: 60, source: 'cg', updatedAtMs: Date.now() }));
    mocks.getBatchSolanaTokenPrices.mockResolvedValue({ [SOL_MINT]: { priceUsd: 60 } });
    mocks.getTokenMetadataBatch.mockResolvedValue({});
    mocks.getBatchMintAuthorities.mockResolvedValue({});
    mocks.getWalletAnalystPnl.mockResolvedValue(wrap({ totalRealizedPnlUsd: 0, totalUnrealizedPnlUsd: 0, totalTokensTraded: 0, tokenStats: [] }));

    const wA = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';
    const wB = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
    const rollup = await runWalletRollupService([wA, wA, wB]);
    expect(rollup.walletCount).toBe(2);
    expect(rollup.consolidatedReport.solBalance).toBeCloseTo(20, 4);
    expect(rollup.consolidatedReport.totalValueUsd).toBeCloseTo(1200, 1);
  });
});
