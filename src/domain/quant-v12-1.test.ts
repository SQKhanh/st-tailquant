import { describe, expect, it } from 'vitest';
import {
  buildUnifiedAuditBundle,
  serializeAuditBundleJson,
} from '@/domain/export/audit-bundle';
import {
  CARRY_CANDIDATE_TOKENS,
  PERP_ROUND_TRIP_TAKER_BPS,
  computeCashAndCarryRow,
  summarizeCashAndCarryScan,
} from '@/domain/execution/carry-scanner';
import { analyzeDerivativesDivergence } from '@/domain/execution/flow-derivatives';
import {
  consolidateMultiWalletRisk,
  computeCustomPortfolioStress,
  normalizeRollupAddresses,
} from '@/domain/portfolio/rollup';
import { buildWalletRiskReport } from '@/domain/portfolio/risk-engine';
import { computeWalletStressScenarios } from '@/domain/portfolio/stress';
import {
  MAX_SAVED_PRESETS,
  parseSavedPresetsJson,
  readSavedPresets,
  removeTerminalPreset,
  saveTerminalPreset,
  type StorageLike,
} from '@/domain/shared/saved-presets';
import { SOL_MINT, USDC_MINT } from '@/domain/shared/presets';

function makeMockStorage(throwOnSet = false): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (throwOnSet) throw new DOMException('QuotaExceededError');
      map.set(k, v);
    },
  };
}

describe('TailQuant v12.1 Wave 2 Quant Engines & Terminal Utilities', () => {
  it('computes Cash-and-Carry net yield, break-even holding days, negative carry & UNROUTABLE cleanly', () => {
    const solToken = CARRY_CANDIDATE_TOKENS.find((t) => t.symbol === 'SOL')!;
    const cbBtcToken = CARRY_CANDIDATE_TOKENS.find((t) => t.symbol === 'cbBTC')!;
    const jupToken = CARRY_CANDIDATE_TOKENS.find((t) => t.symbol === 'JUP')!;

    const perpPositive = analyzeDerivativesDivergence(
      [
        {
          market: 'Binance (Futures)',
          symbol: 'SOLUSDT',
          contract_type: 'perpetual',
          price: '60.05',
          index: 60.0,
          funding_rate: 0.015, // 0.015 * 3 * 365 = 16.425% ann
          open_interest: 120_000_000,
          volume_24h: 300_000_000,
        },
        {
          market: 'Binance (Futures)',
          symbol: 'BTCUSDT',
          contract_type: 'perpetual',
          price: '48000',
          index: 48000,
          funding_rate: -0.005, // negative annualized funding -5.475%
          open_interest: 500_000_000,
          volume_24h: 1_000_000_000,
        },
      ],
      'SOL',
      60
    );
    expect(perpPositive.annualizedFundingPct).toBeCloseTo(16.425, 3);

    // SOL positive carry: 16.425% funding minus (12 bps spot RT + 10 bps perp RT) = 22 bps = 0.22%
    const solRow = computeCashAndCarryRow({
      token: solToken,
      spotPriceUsd: 60,
      sizeUsd: 25_000,
      perpReport: perpPositive,
      entrySlippageBps: 5,
      exitSlippageBps: 7,
      routeLabels: ['Orca', 'Raydium'],
    });
    expect(solRow.status).toBe('POSITIVE_CARRY');
    expect(solRow.roundTripSlippageBps).toBe(12);
    expect(solRow.roundTripSlippageUsd).toBeCloseTo(30, 6);
    expect(solRow.totalFrictionBps).toBe(12 + PERP_ROUND_TRIP_TAKER_BPS);
    expect(solRow.netAnnualizedCarryPct).toBeCloseTo(16.425 - 0.22, 4);
    expect(solRow.breakEvenHoldingDays).toBeCloseTo((365 * 0.22) / 16.425, 4);

    // cbBTC negative funding -> N/A (Negative Carry)
    const btcPerp = analyzeDerivativesDivergence(
      [
        {
          market: 'OKX (Futures)',
          symbol: 'BTC-USDT-SWAP',
          contract_type: 'perpetual',
          price: '48000',
          index: 48000,
          funding_rate: -0.004,
          open_interest: 200_000_000,
          volume_24h: 400_000_000,
        },
      ],
      cbBtcToken.perpSymbol,
      47_950
    );
    const btcRow = computeCashAndCarryRow({
      token: cbBtcToken,
      spotPriceUsd: 47_950,
      sizeUsd: 25_000,
      perpReport: btcPerp,
      entrySlippageBps: 8,
      exitSlippageBps: 10,
    });
    expect(btcRow.status).toBe('NEGATIVE_CARRY');
    expect(btcRow.breakEvenLabel).toBe('N/A (Negative Carry)');
    expect(btcRow.breakEvenHoldingDays).toBeNull();

    // Unroutable at $5M notional
    const unroutableRow = computeCashAndCarryRow({
      token: jupToken,
      spotPriceUsd: 0.2,
      sizeUsd: 5_000_000,
      perpReport: perpPositive,
      entrySlippageBps: null,
      exitSlippageBps: null,
      unroutable: true,
    });
    expect(unroutableRow.status).toBe('UNROUTABLE');
    expect(unroutableRow.breakEvenLabel).toBe('UNROUTABLE');

    const summary = summarizeCashAndCarryScan([unroutableRow, btcRow, solRow], 25_000);
    expect(summary.bestCarrySymbol).toBe('SOL');
    expect(summary.routableCount).toBe(2);
    expect(summary.positiveCount).toBe(1);
    expect(summary.rows[0].symbol).toBe('SOL');
    expect(summary.rows[2].symbol).toBe('JUP');

    // NVDAx equity token remains strictly blocked from generic crypto perps
    const rwaPerp = analyzeDerivativesDivergence(
      [
        {
          market: 'FakeDex',
          symbol: 'NVDAUSDT',
          contract_type: 'perpetual',
          price: '125',
          index: 125,
          funding_rate: 0.01,
          open_interest: 500_000,
        },
      ],
      'NVDAx',
      125
    );
    expect(rwaPerp.venueCount).toBe(0);
  });

  it('consolidates 1-3 deduplicated wallets at mint level prior to HHI and enforces custom monotonic stress', () => {
    const w1Addr = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
    const w2Addr = '7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE';
    const w3Addr = 'AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK';
    const w4Addr = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';

    expect(
      normalizeRollupAddresses([w1Addr, 'bad-addr', w1Addr, w2Addr, w3Addr, w4Addr], 3)
    ).toEqual([w1Addr, w2Addr, w3Addr]);

    // Splitting 100% SOL across two wallets must merge to HHI = 10,000 (not 5,000!)
    const solReport1 = buildWalletRiskReport(w1Addr, 100, [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        uiAmount: 100,
        priceUsd: 60,
        poolReserveUsd: 10_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);
    const solReport2 = buildWalletRiskReport(w2Addr, 100, [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        uiAmount: 100,
        priceUsd: 60,
        poolReserveUsd: 10_000_000,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
    ]);
    const solCombined = consolidateMultiWalletRisk([solReport1, solReport2], computeWalletStressScenarios);
    expect(solCombined.walletCount).toBe(2);
    expect(solCombined.consolidatedReport.totalValueUsd).toBeCloseTo(12_000, 4);
    expect(solCombined.consolidatedReport.hhiIndex).toBeCloseTo(10_000, 1);

    // Diversified pair: Wallet 1 SOL ($6k) + Wallet 2 USDC ($6k) + Long-Tail Meme ($2k on Wallet 2) -> merged HHI & stress
    const usdcReport = buildWalletRiskReport(w2Addr, 0, [
      {
        mint: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        uiAmount: 6_000,
        priceUsd: 1,
        poolReserveUsd: null,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
      },
      {
        mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
        symbol: 'BONK',
        name: 'Bonk',
        uiAmount: 1_000_000_000,
        priceUsd: 0.000002,
        poolReserveUsd: 40_000, // 5% haircut baseline
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        measuredBeta: 1.5,
      },
    ]);

    const mixedRollup = consolidateMultiWalletRisk(
      [solReport1, usdcReport],
      computeWalletStressScenarios
    );
    expect(mixedRollup.consolidatedReport.totalValueUsd).toBeCloseTo(14_000, 2);
    expect(mixedRollup.consolidatedReport.hhiIndex).toBeLessThan(4_500);

    const rep = mixedRollup.consolidatedReport;
    const zeroShock = computeCustomPortfolioStress(rep, {
      solShockPct: 0,
      freezeMultiplier: 1,
      stableDepegPct: 0,
    });
    expect(zeroShock.postShockUsd).toBeCloseTo(rep.trueExitValueUsd, 4);

    // Monotonicity across SOL shock (-80 <= -50 <= -30 <= 0 <= +50)
    const solGrid = [-80, -50, -30, -10, 0, 25, 50].map((s) =>
      computeCustomPortfolioStress(rep, { solShockPct: s, freezeMultiplier: 2, stableDepegPct: 0 })
    );
    for (let i = 1; i < solGrid.length; i++) {
      expect(solGrid[i].postShockUsd).toBeGreaterThanOrEqual(solGrid[i - 1].postShockUsd);
    }
    // Any non-positive shock stays <= trueExitValueUsd <= totalValueUsd
    for (const crashOutcome of solGrid.slice(0, 5)) {
      expect(crashOutcome.postShockUsd).toBeLessThanOrEqual(rep.trueExitValueUsd + 1e-6);
      expect(rep.trueExitValueUsd).toBeLessThanOrEqual(rep.totalValueUsd + 1e-6);
    }

    // Monotonicity across Freeze (1x >= 2x >= 3x >= 5x) and Depeg (0% >= -5% >= -15%)
    const f1 = computeCustomPortfolioStress(rep, { solShockPct: -20, freezeMultiplier: 1, stableDepegPct: 0 });
    const f5 = computeCustomPortfolioStress(rep, { solShockPct: -20, freezeMultiplier: 5, stableDepegPct: 0 });
    expect(f5.postShockUsd).toBeLessThan(f1.postShockUsd);

    const d0 = computeCustomPortfolioStress(rep, { solShockPct: -20, freezeMultiplier: 2, stableDepegPct: 0 });
    const d15 = computeCustomPortfolioStress(rep, { solShockPct: -20, freezeMultiplier: 2, stableDepegPct: -15 });
    expect(d15.postShockUsd).toBeCloseTo(d0.postShockUsd - 6_000 * 0.15, 2);
  });

  it('persists <= 8 saved presets safely, rejects invalid Base58/corrupt JSON & survives storage QuotaExceeded', () => {
    expect(parseSavedPresetsJson('{broken')).toEqual([]);
    expect(parseSavedPresetsJson('[{"kind":"wallet","value":"invalid"}]')).toEqual([]);

    const storage = makeMockStorage(false);
    const badRes = saveTerminalPreset({ kind: 'wallet', label: 'bad', value: 'not-base58' }, storage);
    expect(badRes.ok).toBe(false);

    const samplePool = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
    const xssSave = saveTerminalPreset(
      { kind: 'pool', label: '<script>alert(1)</script> SOL Core  ', value: samplePool },
      storage
    );
    expect(xssSave.ok).toBe(true);
    expect(xssSave.items[0].label).not.toContain('<');

    // Fill past MAX_SAVED_PRESETS with distinct valid 32-byte System Program / token addresses
    const addrs = [
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
      '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
      'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
      'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
      'AW4jYyLFbstpitrYET5o5KMfvHcXGAJG5ZrEkUaUtyyK',
    ];
    for (let i = 0; i < addrs.length; i++) {
      saveTerminalPreset({ kind: 'wallet', label: `Preset ${i}`, value: addrs[i] }, storage);
    }
    const stored = readSavedPresets(undefined, storage);
    expect(stored.length).toBe(MAX_SAVED_PRESETS);

    const removed = removeTerminalPreset(stored[0].id, storage);
    expect(removed.items.length).toBe(MAX_SAVED_PRESETS - 1);

    const fullStorage = makeMockStorage(true);
    const quotaFail = saveTerminalPreset(
      { kind: 'wallet', label: 'Blocked', value: addrs[0] },
      fullStorage
    );
    expect(quotaFail.ok).toBe(false);
    expect(quotaFail.error).toContain('quota');
  });

  it('builds unified v12.1.0 JSON audit bundle converting NaN/Infinity cleanly to null', () => {
    const bundle = buildUnifiedAuditBundle({
      desk: 'execution',
      origin: 'https://st-tailquant.vercel.app',
      permalinkState: { tab: 'execution', mint: SOL_MINT, sizeUsd: 25_000, dir: 'buy' },
      commitSha: 'abcdef1234567890',
      solanaSlot: 310_555_123,
      inputs: { orderUsd: 25_000, badFloat: Number.NaN },
      outputs: { bestNetCarry: Number.POSITIVE_INFINITY, spotUsd: 60.12 },
    });
    expect(bundle.schema).toBe('tailquant.audit.v1');
    expect(bundle.version).toBe('12.1.0');
    expect(bundle.commitSha).toBe('abcdef123456');
    expect(bundle.permalinkUrl).toContain('tab=execution');

    const rawJson = serializeAuditBundleJson(bundle);
    const reparsed = JSON.parse(rawJson) as typeof bundle;
    expect((reparsed.inputs as { badFloat: unknown }).badFloat).toBeNull();
    expect((reparsed.outputs as { bestNetCarry: unknown }).bestNetCarry).toBeNull();
  });
});
