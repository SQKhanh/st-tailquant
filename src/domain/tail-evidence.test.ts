import { describe, expect, it } from 'vitest';
import { mulberry32 } from './shared/gaussian';
import { computeBootstrapTailCis, isCornishFisherMonotonic } from './backtest/statistics';
import { computeTailRiskMetrics } from './backtest/friction';

// Independent oracle: divide each observation into 100 equal masses. The
// bottom 1% is exactly n units; take the signed mean, then apply the loss floor.
function expectedShortfall(xs: number[]) {
  const sorted = [...xs].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < xs.length; ++i) sum += sorted[Math.floor(i / 100)];
  return Math.max(0, -100 * sum / xs.length);
}

describe('Empirical expected shortfall at 99% confidence', () => {
  it('does not silently substitute the worst 3% for 1%', () => {
    const xs = [-0.90, -0.03, -0.03, ...Array<number>(97).fill(0)];
    expect(computeTailRiskMetrics(xs).cvar99Pct).toBeCloseTo(90, 10);
  });

  it('matches a mass-partition oracle, is permutation/replication invariant and retains non-losses', () => {
    for (const n of [4, 67, 99, 100, 101, 150, 199, 200, 365, 720]) {
      for (const next of [-0.02, 0, 0.03]) {
        const xs = [-0.75, ...Array<number>(n - 1).fill(next)];
        const expected = expectedShortfall(xs);
        for (const sample of [xs, xs.slice().reverse(), xs.concat(xs)]) {
          const { var95Pct, cvar99Pct } = computeTailRiskMetrics(sample);
          expect(cvar99Pct).toBeCloseTo(expected, 8);
          expect(cvar99Pct + 1e-8).toBeGreaterThanOrEqual(var95Pct);
        }
      }
    }
  });
});

it('rank resampling matches full-sort bootstrap for ties, sparse losses and both tails', () => {
  for (const n of [5, 90, 100, 150, 200, 720]) {
    for (const seed of [27, 123]) {
      const data = Array.from({ length: n }, (_, j) => j === 0 ? -0.9 : ((j * seed % 31) - 3) / 100);
      const rand = mulberry32(seed), vs: number[] = [], es: number[] = [];
      for (let i = 0; i < 50; i++) {
        const sorted = Array.from({ length: n }, () => data[Math.floor(rand() * n)]).sort((a,b) => a-b);
        vs.push(Math.max(0, -100 * sorted[Math.floor(0.05 * n)]));
        es.push(expectedShortfall(sorted));
      }
      const result = computeBootstrapTailCis(data, seed, 50);
      for (const [key, i] of [['low',2], ['median',25], ['high',47]] as const) {
        expect(result.var95Ci[key]).toBeCloseTo(vs.sort((a,b) => a-b)[i], 9);
        expect(result.cvar99Ci[key]).toBeCloseTo(es.sort((a,b) => a-b)[i], 9);
      }
    }
  }
});

it('guards the full Cornish-Fisher derivative including extrema between sampled points', () => {
  for (const k of [-0.72, 8, 8.01]) expect(isCornishFisherMonotonic(0,k)).toBe(false);
  for (const k of [-0.70, 0, 7.99]) expect(isCornishFisherMonotonic(0,k)).toBe(true);
  const random = mulberry32(20261214);
  for (let i = 0; i < 512; i++) {
    const s = random() * 12 - 6, k = random() * 42 - 2;
    // Reflection swaps interval endpoints and preserves monotonicity.
    const valid = isCornishFisherMonotonic(s,k);
    expect(isCornishFisherMonotonic(-s,k)).toBe(valid);
    if (!valid) continue;
    let minimum = Infinity;
    for (let j = -350; j <= 350; j++) {
      const z = j / 100;
      const derivative = 1 + 2*z*s/6 + (3*z*z-3)*k/24 - (6*z*z-5)*s*s/36;
      minimum = Math.min(derivative, minimum);
    }
    expect(minimum).toBeGreaterThan(0);
  }
});
