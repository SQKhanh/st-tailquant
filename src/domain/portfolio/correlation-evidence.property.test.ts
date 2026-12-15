import { describe, expect, it } from 'vitest';
import { computeCorrelationAndTailMatrix as calculate } from './correlation';

const day = 86_400;
function asset(symbol: string, changes: number[], start = 0, step = 1) {
  let v = 100;
  return { symbol, isRwa: false, bars: [0, ...changes].map((r, i) => {
    v *= Math.exp(r / 100);
    return { timestamp: (20_000 + i * step + start) * day, close: v, open: v, high: v, low: v, volume: 1 };
  }) };
}
const curve = [-9, 1, -8, 2, -7, 3, -1, 2, 1, 1, 2, 3];
const bench = asset('SOL', curve);

describe('Only overlapping one-day movements can support a crash-tail verdict', () => {
  it('does not silently use the first available token in place of SOL', () => {
    for (const names of [['JUP'], ['JUP', 'WIF', 'BONK'], ['WIF', 'BONK', 'JUP']]) {
      expect(() => calculate(names.map(name => asset(name, curve)))).toThrow(/SOL/);
    }
  });

  it('separates missing cells from measured zero, even after serialization', () => {
    for (const offset of [-120, -13, 13, 90]) {
      const r = calculate([bench, asset('FAR', curve, offset)]);
      expect(r.pearsonMatrix[0][1]).toBeNull();
      expect(r.spearmanMatrix[1][0]).toBeNull();
      expect(r.crashTailRows[1]).toMatchObject({ overlapDays: 0, crashDayCount: 0,
        crashTailCorr: null, crashTailBeta: null, avgReturnOnCrashPct: null, verdict: 'INSUFFICIENT_DATA' });
      expect([r.bestDiversifierSymbol, r.highestContagionSymbol]).toEqual(['—', '—']);
      expect(JSON.parse(JSON.stringify(r))).toEqual(r);
    }
    const zero = calculate([bench, asset('ZERO', [1, 1, -2, 1, 1, 1, 1, 2, 3, 4, 5, 6])]);
    expect(zero.crashTailRows[1].crashTailCorr).toBeCloseTo(0, 10);
    expect(zero.crashTailRows[1].verdict).toBe('TRUE_DIVERSIFIER');
    expect(zero.bestDiversifierSymbol).toBe('ZERO');
  });

  it('guards full and crash counts separately and excludes even diagonals without variance', () => {
    for (let n = 0; n <= curve.length; ++n) {
      const r = calculate([bench, asset('PEER', curve.slice(0, n))]);
      expect(r.pearsonMatrix[1][0]).toBe(n >= 4 ? 1 : null);
      expect(r.spearmanMatrix[1][0]).toBe(n >= 4 ? 1 : null);
      expect(r.crashTailRows[1].crashTailCorr).toBe(n >= 5 ? 1 : null);
      expect(r.crashTailRows[1].crashTailBeta).toBe(n >= 5 ? 1 : null);
      expect(r.bestDiversifierSymbol).toBe(n >= 5 ? 'PEER' : '—');
    }
    for (const peer of [asset('FLAT', curve.map(() => 0)), asset('GAPPED', curve, 0, 2)]) {
      const r = calculate([bench, peer, asset('VALID', curve)]);
      expect(r.pearsonMatrix[1]).toEqual([null, null, null]);
      expect(r.spearmanMatrix[1]).toEqual([null, null, null]);
      expect(r.crashTailRows[1].verdict).toBe('INSUFFICIENT_DATA');
      expect([r.bestDiversifierSymbol, r.highestContagionSymbol]).toEqual(['VALID', 'VALID']);
    }
  });

  it('requires eight anchor observations and variable crash returns, independent of input ordering', () => {
    for (const n of [4, 7, 8, 12]) {
      const r = calculate([asset('B', curve), asset('SOL', curve.slice(0, n))]);
      expect(r.pearsonMatrix[0][1]).toBe(1);
      expect(r.crashTailRows[0].crashTailCorr).toBe(n < 12 ? null : 1);
    }
    const constantCrash = calculate([bench, asset('B', [0, 1, 0, 2, 0, 3, 2, -1, -3, 1, 4, -2])]);
    expect(constantCrash.crashTailRows[1].crashTailCorr).toBeNull();
    expect(constantCrash.crashTailRows[1].verdict).toBe('INSUFFICIENT_DATA');
  });
});
