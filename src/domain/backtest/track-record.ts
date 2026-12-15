// Invert the one-sided 95% Deflated Sharpe test, holding moments and the
// trials-adjusted benchmark fixed. This is a count of returns, not candles.
const Z95 = 1.6448536269514722;
export type TrackRecord =
  | { minTrlBars: number; minTrlStatus: 'finite' }
  | { minTrlBars: null; minTrlStatus: 'unavailable' | 'unattainable' | 'out-of-range' };

export type SampleAssessment = TrackRecord & {
  periodsPerYear: number | null;
  minBtlYears: number;
  minBtlBars: number;
  isSampleSufficient: boolean;
};

// Every finite double is an integer multiple of 2^-1074. The common scale
// lets us take a ceiling without rounding a near-integer ratio down by one.
// This runs once per audit, never inside the bar, trial or bootstrap loops.
function units(value: number): bigint {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(value));
  const bits = view.getBigUint64(0);
  const exp = bits >> 52n;
  const hidden = 1n << 52n;
  const magnitude = exp === 0n ? bits : (hidden | (bits & (hidden - 1n))) << (exp - 1n);
  return value < 0 ? -magnitude : magnitude;
}

export function minimumTrackRecord(
  annualSharpe: number,
  benchmark: number,
  periodsPerYear: number,
  varianceFactor: number
): TrackRecord {
  if (![annualSharpe, benchmark, periodsPerYear, varianceFactor].every(Number.isFinite) ||
      periodsPerYear <= 0 || varianceFactor <= 0) {
    return { minTrlBars: null, minTrlStatus: 'unavailable' };
  }
  if (annualSharpe <= benchmark) return { minTrlBars: null, minTrlStatus: 'unattainable' };

  // (T-1) × (SRannual − benchmark)² ≥ z² × F × periods/year.
  // Each side has four factors in the same units, including two 1s on the left.
  const numerator = units(Z95) ** 2n * units(varianceFactor) * units(periodsPerYear);
  const denominator = ((units(annualSharpe) - units(benchmark)) * units(1)) ** 2n;
  const required = 1n + (numerator + denominator - 1n) / denominator;
  return required <= BigInt(Number.MAX_SAFE_INTEGER)
    ? { minTrlBars: Number(required), minTrlStatus: 'finite' }
    : { minTrlBars: null, minTrlStatus: 'out-of-range' };
}
