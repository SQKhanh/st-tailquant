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
  fullPearson: number | null;
  fullSpearman: number | null;
  crashDayCount: number;
  crashTailCorr: number | null;
  crashTailBeta: number | null;
  avgReturnOnCrashPct: number | null;
  verdict: 'INSUFFICIENT_DATA' | 'TRUE_DIVERSIFIER' | 'MILD_HEDGE' | 'LOW_BETA_COMOVEMENT' | 'CRASH_CONTAGION';
}

export interface CorrelationMatrixResult {
  benchmarkSymbol: string;
  symbols: string[];
  pearsonMatrix: (number | null)[][];
  spearmanMatrix: (number | null)[][];
  crashTailRows: CrashTailDependenceRow[];
  bestDiversifierSymbol: string;
  highestContagionSymbol: string;
}

function toDailyReturnMap(bars: OhlcvBar[]): Map<number, number> {
  const sorted = [...bars].filter((b) => Number.isFinite(b.close) && b.close > 0).sort((a, b) => a.timestamp - b.timestamp);
  const out = new Map<number, number>();
  for (let i = 1; i < sorted.length; i++) {
    const day = Math.floor(sorted[i].timestamp / 86_400);
    const prevDay = Math.floor(sorted[i - 1].timestamp / 86_400);
    // Do not align a multi-day change to a peer’s single-day move.
    if (day === prevDay + 1) {
      out.set(day, Math.log(sorted[i].close / sorted[i - 1].close));
    }
  }
  return out;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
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
  if (!Number.isFinite(den) || den <= 1e-12) return null;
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

function spearman(xs: number[], ys: number[]): number | null {
  return pearson(rankWithTies(xs), rankWithTies(ys));
}

export function computeCorrelationAndTailMatrix(
  seriesList: AssetReturnSeries[],
  benchmarkSymbol = 'SOL'
): CorrelationMatrixResult {
  const benchIdx = seriesList.findIndex(s => s.symbol === benchmarkSymbol);
  if (benchIdx < 0) throw new Error(`${benchmarkSymbol} benchmark unavailable`);
  const maps = seriesList.map(s => toDailyReturnMap(s.bars));
  const grid = () => maps.map(() => Array<number | null>(maps.length).fill(null));
  const pearsonMatrix = grid();
  const spearmanMatrix = grid();
  for (let i = 0; i < maps.length; i++) {
    for (let j = i; j < maps.length; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [day, rx] of maps[i]) {
        const ry = maps[j].get(day);
        if (ry !== undefined) {
          xs.push(rx);
          ys.push(ry);
        }
      }
      if (xs.length < 4) continue;
      const p = pearson(xs, ys);
      if (p === null) continue;
      pearsonMatrix[i][j] = pearsonMatrix[j][i] = p;
      spearmanMatrix[i][j] = spearmanMatrix[j][i] = spearman(xs, ys);
    }
  }

  const benchMap = maps[benchIdx];
  const sorted = [...benchMap.values()].sort((a, b) => a - b);
  // Worst floor(N/4) benchmark observations, including ties. Never widen
  // the tail to reach a minimum count or substitute the full correlation.
  const cutoff = sorted.length >= 8 ? sorted[Math.floor(sorted.length / 4) - 1] : null;
  const crashTailRows: CrashTailDependenceRow[] = seriesList.map((asset, idx) => {
    let overlapDays = 0;
    const crashX: number[] = [];
    const crashY: number[] = [];
    for (const [day, rb] of benchMap) {
      const ra = maps[idx].get(day);
      if (ra === undefined) continue;
      overlapDays++;
      if (cutoff !== null && rb <= cutoff) {
        crashX.push(rb);
        crashY.push(ra);
      }
    }

    const fullPearson = pearsonMatrix[benchIdx][idx];
    const fullSpearman = spearmanMatrix[benchIdx][idx];
    const tail = fullPearson === null ? null : pearson(crashX, crashY);
    const unavailable: CrashTailDependenceRow = {
      symbol: asset.symbol, isRwa: asset.isRwa, overlapDays, fullPearson, fullSpearman,
      crashDayCount: crashX.length, crashTailCorr: null, crashTailBeta: null,
      avgReturnOnCrashPct: null, verdict: 'INSUFFICIENT_DATA',
    };
    if (tail === null) return unavailable;
    const mb = crashX.reduce((a, b) => a + b, 0) / crashX.length;
    const ma = crashY.reduce((a, b) => a + b, 0) / crashY.length;
    const cov = crashX.reduce((acc, b, k) => acc + (b - mb) * (crashY[k] - ma), 0);
    const varB = crashX.reduce((acc, b) => acc + (b - mb) ** 2, 0);
    if (!(varB > 1e-12)) return unavailable;
    const beta = Math.max(-2, Math.min(4, cov / varB));
    const abs = Math.abs(tail);
    return {
      ...unavailable, crashTailCorr: tail, crashTailBeta: beta, avgReturnOnCrashPct: ma * 100,
      verdict: abs < 0.25 ? 'TRUE_DIVERSIFIER' : abs < 0.55 ? 'MILD_HEDGE'
        : beta < 0.5 ? 'LOW_BETA_COMOVEMENT' : 'CRASH_CONTAGION',
    };
  });

  const eligible = crashTailRows.filter(
    (r): r is CrashTailDependenceRow & { crashTailCorr: number } =>
      r.symbol !== benchmarkSymbol && r.crashTailCorr !== null
  );
  const byLeastCorr = [...eligible].sort((a, b) => Math.abs(a.crashTailCorr) - Math.abs(b.crashTailCorr));
  const byMostCorr = [...eligible].sort((a, b) => b.crashTailCorr - a.crashTailCorr);

  return {
    benchmarkSymbol,
    symbols: seriesList.map(s => s.symbol),
    pearsonMatrix,
    spearmanMatrix,
    crashTailRows,
    bestDiversifierSymbol: byLeastCorr[0]?.symbol || '—',
    highestContagionSymbol: byMostCorr[0]?.symbol || '—',
  };
}
