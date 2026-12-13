import { describe, expect, it } from 'vitest';
import type { ExecutionMatrixRow } from '@/domain/execution/types';
import { buildBriefCsvExport, buildBriefMarkdownSummary } from './briefExport';

function makeUnroutableRow(symbol: string): ExecutionMatrixRow {
  return {
    rank: 2,
    symbol,
    name: `${symbol} Token`,
    mint: 'So11111111111111111111111111111111111111112',
    poolAddress: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
    badge: 'Test',
    isRwa: false,
    reserveUsd: 1_000_000,
    poolVolume24hUsd: 500_000,
    referencePriceUsd: 100,
    crossVenueBasisBps: 0,
    singleClipImpactBps: null,
    singleClipCostUsd: 0,
    optimalSlices: 1,
    optimalClipSizeUsd: 5_000_000,
    optimalTwapImpactBps: null,
    optimalTwapCostUsd: 0,
    savingsUsd: 0,
    hourlyVolPct: 1.5,
    almgrenDrift90Usd: 0,
    netAllInCostBps: 0,
    fillabilityTier: 'UNROUTABLE',
    status: 'UNROUTABLE',
  };
}

describe('Brief Export Formula Injection & UNROUTABLE Parity', () => {
  it('pairs the quoted split with drift and excludes missing baselines from savings', () => {
    const row: ExecutionMatrixRow = {
      ...makeUnroutableRow('TEST'), status: 'ROUTABLE', singleClipImpactBps: 100,
      optimalTwapImpactBps: 60, optimalSlices: 4, optimalClipSizeUsd: 250, savingsUsd: 4, almgrenDrift90Usd: 8,
    };
    const state = {
      generatedAt: '2026-12-13T00:00:00Z', slot: null, basket: null, lpTop: null,
      lpVolPct: 0, lpDailyVolPct: 0, topRwas: [], wallet: null, walletStress: [],
      matrix: {
        orderSizeUsd: 1000, direction: 'buy' as const, bestSymbol: 'TEST', worstSymbol: 'TEST',
        dispersionBps: 0, rows: [row, { ...row, symbol: 'MISSING', singleClipImpactBps: null, savingsUsd: 999 }],
      },
    };
    for (const output of [buildBriefMarkdownSummary(state), buildBriefCsvExport(state)]) {
      expect(output).toContain('$4.00 | 90% drift ±$8.00');
      expect(output).not.toContain('$999');
    }
  });

  it('escapes dangerous spreadsheet formulas via escapeCsvCell while keeping UNROUTABLE honest', () => {
    const csv = buildBriefCsvExport({
      generatedAt: '2026-12-10T12:00:00Z',
      slot: 300_000_000,
      basket: null,
      lpTop: null,
      lpVolPct: 40,
      lpDailyVolPct: 2,
      matrix: {
        orderSizeUsd: 5_000_000,
        direction: 'buy',
        bestSymbol: 'SOL',
        worstSymbol: 'WIF',
        dispersionBps: 45,
        rows: [makeUnroutableRow('=CMD|calc')],
      },
      topRwas: [],
      wallet: null,
      walletStress: [],
    });

    expect(csv).toContain("'=CMD|calc");
    expect(csv).toContain('UNROUTABLE');

    const md = buildBriefMarkdownSummary({
      generatedAt: '2026-12-10T12:00:00Z',
      slot: 300_000_000,
      basket: null,
      lpTop: null,
      lpVolPct: 40,
      lpDailyVolPct: 2,
      matrix: {
        orderSizeUsd: 5_000_000,
        direction: 'buy',
        bestSymbol: 'SOL',
        worstSymbol: 'WIF',
        dispersionBps: 45,
        rows: [makeUnroutableRow('NVDAx')],
      },
      topRwas: [],
      wallet: null,
      walletStress: [],
    });
    expect(md).toContain('# TailQuant v13.2');
    expect(md).toContain('UNROUTABLE');
  });
});
