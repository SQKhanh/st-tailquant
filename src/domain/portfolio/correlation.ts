import type { OhlcvBar } from '../shared/types';

export interface AssetReturnSeries {
  symbol: string;
  isRwa: boolean;
  bars: OhlcvBar[];
}

export interface CrashTailDependenceRow {
  symbol: string;
  isRwa: boolean;
  overlapDays: number;
  fullPearson: number;
  fullSpearman: number;
  crashDayCount: number;
  crashTailCorr: number;
  crashTailBeta: number;
  avgReturnOnCrashPct: number;
  verdict: 'TRUE_DIVERSIFIER' | 'MILD_HEDGE' | 'LOW_BETA_COMOVEMENT' | 'CRASH_CONTAGION';
}

export interface CorrelationMatrixResult {
  benchmarkSymbol: string;
  symbols: string[];
  pearsonMatrix: number[][];
  spearmanMatrix: number[][];
  crashTailRows: CrashTailDependenceRow[];
  bestDiversifierSymbol: string;
  highestContagionSymbol: string;
}

function toDailyReturnMap(bars: OhlcvBar[]): Map<number, number> {
  const sorted = [...bars].filter((b) => b.close > 0).sort((a, b) => a.timestamp - b.timestamp);
  const out = new Map<number, number>();
  for (let i = 1; i < sorted.length; i++) {
    const day = Math.floor(sorted[i].timestamp / 86_400);
    const prevDay = Math.floor(sorted[i - 1].timestamp / 86_400);
    if (day > prevDay) {
      out.set(day, Math.log(sorted[i].close / sorted[i - 1].close));
    }
  }
  return out;
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const den = Math.sqrt(dx2 * dy2);
  if (!(den > 1e-12)) return 0;
  return Math.max(-1, Math.min(1, num / den));
}

function rankWithTies(vals: number[]): number[] {
  const idx = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let k = 0;
  while (k < idx.length) {
    let j = k;
    while (j + 1 < idx.length && idx[j + 1].v === idx[k].v) j++;
    const avgRank = (k + j) / 2 + 1;
    for (let t = k; t <= j; t++) ranks[idx[t].i] = avgRank;
    k = j + 1;
  }
  return ranks;
}

function spearman(xs: number[], ys: number[]): number {
  if (xs.length < 3) return 0;
  return pearson(rankWithTies(xs), rankWithTies(ys));
}

export function computeCorrelationAndTailMatrix(
  seriesList: AssetReturnSeries[],
  benchmarkSymbol = 'SOL'
): CorrelationMatrixResult {
  const maps = seriesList.map((s) => toDailyReturnMap(s.bars));
  const nAssets = seriesList.length;
  const pearsonMatrix: number[][] = Array.from({ length: nAssets }, () => Array(nAssets).fill(0));
  const spearmanMatrix: number[][] = Array.from({ length: nAssets }, () => Array(nAssets).fill(0));

  for (let i = 0; i < nAssets; i++) {
    pearsonMatrix[i][i] = 1;
    spearmanMatrix[i][i] = 1;
    for (let j = i + 1; j < nAssets; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [day, rx] of maps[i].entries()) {
        const ry = maps[j].get(day);
        if (ry !== undefined) {
          xs.push(rx);
          ys.push(ry);
        }
      }
      const p = xs.length >= 4 ? pearson(xs, ys) : 0;
      const s = xs.length >= 4 ? spearman(xs, ys) : 0;
      pearsonMatrix[i][j] = p;
      pearsonMatrix[j][i] = p;
      spearmanMatrix[i][j] = s;
      spearmanMatrix[j][i] = s;
    }
  }

  const benchIdx = Math.max(
    0,
    seriesList.findIndex((s) => s.symbol === benchmarkSymbol)
  );
  const benchMap = maps[benchIdx] ?? new Map<number, number>();
  const sortedBenchRets = [...benchMap.values()].sort((a, b) => a - b);
  const q25Cutoff =
    sortedBenchRets.length >= 8
      ? sortedBenchRets[Math.max(2, Math.floor(sortedBenchRets.length * 0.25) - 1)]
      : 0;

  const crashTailRows: CrashTailDependenceRow[] = seriesList.map((asset, idx) => {
    if (idx === benchIdx) {
      const crashDays = sortedBenchRets.filter((r) => r <= q25Cutoff);
      return {
        symbol: asset.symbol,
        isRwa: asset.isRwa,
        overlapDays: benchMap.size,
        fullPearson: 1,
        fullSpearman: 1,
        crashDayCount: crashDays.length,
        crashTailCorr: 1,
        crashTailBeta: 1,
        avgReturnOnCrashPct:
          crashDays.length > 0 ? (crashDays.reduce((a, b) => a + b, 0) / crashDays.length) * 100 : 0,
        verdict: 'CRASH_CONTAGION',
      };
    }

    const xs: number[] = [];
    const ys: number[] = [];
    const crashX: number[] = [];
    const crashY: number[] = [];

    for (const [day, rb] of benchMap.entries()) {
      const ra = maps[idx].get(day);
      if (ra !== undefined) {
        xs.push(rb);
        ys.push(ra);
        if (rb <= q25Cutoff) {
          crashX.push(rb);
          crashY.push(ra);
        }
      }
    }

    const crashTailCorr = crashX.length >= 3 ? pearson(crashX, crashY) : pearsonMatrix[benchIdx][idx];
    const mb = crashX.length > 0 ? crashX.reduce((a, b) => a + b, 0) / crashX.length : 0;
    const ma = crashY.length > 0 ? crashY.reduce((a, b) => a + b, 0) / crashY.length : 0;
    const cov = crashX.reduce((acc, b, k) => acc + (b - mb) * (crashY[k] - ma), 0);
    const varB = crashX.reduce((acc, b) => acc + (b - mb) ** 2, 0);
    const crashTailBeta =
      crashX.length >= 3 && varB > 1e-12 ? Math.max(-2, Math.min(4, cov / varB)) : 0;

    const absCrashCorr = Math.abs(crashTailCorr);
    const verdict: CrashTailDependenceRow['verdict'] =
      absCrashCorr < 0.25
        ? 'TRUE_DIVERSIFIER'
        : absCrashCorr < 0.55
          ? 'MILD_HEDGE'
          : crashTailBeta < 0.5
            ? 'LOW_BETA_COMOVEMENT'
            : 'CRASH_CONTAGION';

    return {
      symbol: asset.symbol,
      isRwa: asset.isRwa,
      overlapDays: xs.length,
      fullPearson: pearsonMatrix[benchIdx][idx],
      fullSpearman: spearmanMatrix[benchIdx][idx],
      crashDayCount: crashX.length,
      crashTailCorr,
      crashTailBeta,
      avgReturnOnCrashPct: ma * 100,
      verdict,
    };
  });

  const nonBench = crashTailRows.filter((r) => r.symbol !== seriesList[benchIdx]?.symbol);
  const byLeastCorr = [...nonBench].sort(
    (a, b) => Math.abs(a.crashTailCorr) - Math.abs(b.crashTailCorr)
  );
  const byMostCorr = [...nonBench].sort((a, b) => b.crashTailCorr - a.crashTailCorr);

  return {
    benchmarkSymbol: seriesList[benchIdx]?.symbol || benchmarkSymbol,
    symbols: seriesList.map((s) => s.symbol),
    pearsonMatrix,
    spearmanMatrix,
    crashTailRows,
    bestDiversifierSymbol: byLeastCorr[0]?.symbol || '—',
    highestContagionSymbol: byMostCorr[0]?.symbol || '—',
  };
}
