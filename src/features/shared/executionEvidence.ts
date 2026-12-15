import type { ExecutionDepthMatrixResult, ExecutionMatrixRow, HourlyVolSource } from '@/domain/execution/types';
import { fmtNum, fmtUsd, formatSignedUsd } from '@/domain/shared/format';

export function volatilityBasis(source?: HourlyVolSource) {
  switch (source) {
    case 'hourly': return 'hourly candles';
    case 'daily': return 'daily candles scaled to hourly';
    case 'assumed': return 'assumed, not observed';
    default: return 'source unknown';
  }
}

type ComparableRow = ExecutionMatrixRow & { savingsUsd: number };

export function comparisonAvailable(row: ExecutionMatrixRow): row is ComparableRow {
  return !row.unavailableReason && row.status === 'ROUTABLE' &&
    row.singleClipImpactBps !== null && row.optimalTwapImpactBps !== null &&
    row.savingsUsd !== null && Number.isFinite(row.savingsUsd);
}

export function matrixCoverage(matrix: ExecutionDepthMatrixResult) {
  const count = matrix.rows.filter(comparisonAvailable).length;
  return count + '/' + matrix.rows.length + ' markets comparable';
}

// Compare unlike risks without treating a drift band as an expected cost.
export function splitEvidence(row: ComparableRow) {
  const drift = row.almgrenDrift90Usd;
  const low = row.savingsUsd - drift;
  const high = row.savingsUsd + drift;
  const duration = row.scheduleDurationHours ? ' over ' + row.scheduleDurationHours + 'h' : '';
  const quote = row.clipAtQuotedTier === undefined ? 'clip basis unknown' :
    row.clipAtQuotedTier ? 'clip at a quoted tier' : 'clip estimated from quote tiers';
  const basis = quote + ' · hourly volatility ' + fmtNum(row.hourlyVolPct) + '% (' +
    volatilityBasis(row.hourlyVolSource) + ')';
  const range = formatSignedUsd(low) + ' to ' + formatSignedUsd(high);
  const caveat = row.savingsUsd <= 0 ? 'No impact saving from this split.' :
    low <= 0 ? 'Drift could erase the saving.' : 'The saving exceeds modeled drift, but fills are not guaranteed.';
  return {
    low, high, basis, range, caveat,
    summary: row.symbol + ' · ' + row.optimalSlices + ' clips of ' + fmtUsd(row.optimalClipSizeUsd) +
      duration + ' | Impact advantage vs one clip ' + fmtUsd(row.savingsUsd) +
      ' | 90% drift ±' + fmtUsd(drift),
  };
}
