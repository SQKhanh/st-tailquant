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
    savingsUsd: null,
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
      hourlyVolSource: 'assumed', hourlyVolPct: 1.2, clipAtQuotedTier: false, scheduleDurationHours: 1,
      optimalTwapImpactBps: 60, optimalSlices: 4, optimalClipSizeUsd: 250, savingsUsd: 4, almgrenDrift90Usd: 8,
    };
    const state = {
      origin: 'missing' as const, warnings: ['matrix inputs'],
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
      expect(output).toContain('Backtest snapshot unavailable');
      expect(output).toContain('No basket included');
      expect(output).toContain('matrix inputs');
      expect(output).toContain('1/2 markets comparable');
      expect(output).toContain('-$4.00 to +$12.00');
      expect(output).toContain('1.20% (assumed, not observed)');
      expect(output).toContain('clip estimated from quote tiers');
    }
  });

  it('exports increased split costs as negative, not as savings, a recommendation or a missing quote', () => {
    const row: ExecutionMatrixRow = {
      ...makeUnroutableRow('LOSS'), status: 'ROUTABLE', singleClipImpactBps: 40,
      optimalTwapImpactBps: 80, optimalSlices: 25, optimalClipSizeUsd: 40, savingsUsd: -4,
    };
    const state = {
      generatedAt: '2026-12-13T00:00:00Z', slot: null, basket: null, lpTop: null,
      lpVolPct: 0, lpDailyVolPct: 0, topRwas: [], wallet: null, walletStress: [],
      matrix: {
        orderSizeUsd: 1000, direction: 'sell' as const, bestSymbol: 'LOSS', worstSymbol: 'LOSS',
        dispersionBps: 0, rows: [row, makeUnroutableRow('NO_QUOTE')],
      },
    };
    for (const output of [buildBriefMarkdownSummary(state), buildBriefCsvExport(state)]) {
      expect(output).toContain('Impact advantage vs one clip -$4.00');
      expect(output).not.toContain('Impact advantage vs one clip $0.00');
    }
    expect(buildBriefCsvExport(state)).toContain('N/A: UNROUTABLE');
    expect(buildBriefMarkdownSummary(state)).toContain('Higher impact: LOSS');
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

describe('Detached Brief data credits', () => {
  const state = {
    generatedAt: '2026-12-10T12:00:00Z', slot: null, basket: null, lpTop: null,
    lpVolPct: 0, lpDailyVolPct: 0, topRwas: [], wallet: null, walletStress: [],
    warnings: ['cached server data'],
  };
  function exportsFor(rows: ExecutionMatrixRow[] | null) {
    const matrix = rows && {
      orderSizeUsd: 25_000, direction: 'buy' as const, bestSymbol: 'TEST', worstSymbol: 'TEST',
      dispersionBps: 0, rows,
    };
    const view = { ...state, matrix };
    const md = buildBriefMarkdownSummary(view);
    const csv = buildBriefCsvExport(view);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('Section,Metric,Value,Note');
    expect(lines.filter(line => line.startsWith('Brief,Data sources,'))).toHaveLength(1);
    for (const text of [md, csv]) {
      expect(text).toContain('CoinGecko API & GeckoTerminal');
      expect(text).toContain('Backtest unavailable');
      expect(text).toContain('cached server data');
      expect(text).not.toMatch(/live (quotes|fills|Jupiter)/i);
    }
    return [md, csv];
  }

  it('distinguishes omitted markets from unavailable quotes and signed split comparisons', () => {
    for (const text of exportsFor(null)) expect(text).toContain('Jupiter quotes not included');
    for (const text of exportsFor([])) expect(text).toContain('Jupiter quotes unavailable');
    for (let mask = 0; mask < 32; mask++) {
      const rows = [0, 25, 5000, 5001, 10000].map((impact, i): ExecutionMatrixRow => {
        const row = makeUnroutableRow('ASSET' + i);
        return mask & (1 << i) ? {
          ...row, singleClipImpactBps: impact, status: i < 3 ? 'ROUTABLE' : 'LIQUIDITY_EXHAUSTED',
        } : row;
      });
      const count = mask.toString(2).replaceAll('0', '').length;
      const before = structuredClone(rows);
      for (const text of exportsFor(rows)) {
        expect(text).toContain(count ? 'Jupiter indicative single-clip impact estimates (' + count +
          '/5 markets), not fills' : 'Jupiter quotes unavailable');
        expect(text).toContain('0/5 markets comparable');
      }
      expect(rows).toEqual(before);
    }
  });

  it('does not name a missing quote as the highest impact alongside a valid low', () => {
    const lowest: ExecutionMatrixRow = { ...makeUnroutableRow('FIRST'), status: 'ROUTABLE', singleClipImpactBps: 0 };
    const highest: ExecutionMatrixRow = { ...lowest, symbol: 'LAST', singleClipImpactBps: 42 };
    const report = (row: ExecutionMatrixRow) => buildBriefMarkdownSummary({
      ...state, matrix: {
        orderSizeUsd: 1000, direction: 'sell', bestSymbol: 'FIRST', worstSymbol: 'LAST',
        dispersionBps: 42, rows: [lowest, row],
      },
    });
    expect(report(highest)).toContain('FIRST (0.0 bps) | Highest: LAST');
    for (const invalid of [{ referencePriceUsd: null }, { singleClipImpactBps: 10001 }]) {
      const md = report({ ...highest, ...invalid });
      expect(md).toContain('FIRST (0.0 bps)');
      expect(md).not.toContain('Highest: LAST');
      expect(md).toContain('LAST: Quotes unavailable');
    }
  });

  it('does not advertise contradictory or malformed impact fields as estimates', () => {
    const row: ExecutionMatrixRow = { ...makeUnroutableRow('TEST'), status: 'ROUTABLE', singleClipImpactBps: 3 };
    const invalid: Partial<ExecutionMatrixRow>[] = [
      { status: 'UNAVAILABLE' }, { status: 'UNROUTABLE' }, { status: 'LIQUIDITY_EXHAUSTED' },
      { unavailableReason: 'Timed out' },
      ...[undefined, null, NaN, Infinity, -1, 5001, 10001, '1'].map(n => ({ singleClipImpactBps: n as number })),
      ...[undefined, null, NaN, Infinity, -1, 0, '1'].map(n => ({ referencePriceUsd: n as number })),
    ];
    for (const patch of invalid) {
      for (const text of exportsFor([{ ...row, ...patch }])) {
        expect(text).toContain('Jupiter quotes unavailable');
        expect(text).not.toContain('Lowest measured impact');
        expect(text).not.toMatch(/(NaN|Infinity|3\.0) bps/);
      }
    }
  });
});
