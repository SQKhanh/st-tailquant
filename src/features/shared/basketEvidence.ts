import { hasComparison } from '@/domain/backtest/comparison';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPp, fmtUsd, formatSignedUsd } from '@/domain/shared/format';

export function basketEvidence(b: BasketBacktestResult, m: NonNullable<BasketBacktestResult['cohortMeta']>) {
  const pnl = b.runs.reduce((sum, r) => sum + r.result.netPnlUsd, 0);
  const gross = b.runs.reduce((sum, r) => sum + r.result.grossPnlUsd, 0);
  const ledger = 'Gross ' + formatSignedUsd(gross) + ' · Fees ' + fmtUsd(b.totalFeeDragUsd) +
    ' · Slippage ' + fmtUsd(b.totalSlippageDragUsd) + ' · Net ' + formatSignedUsd(pnl);
  const difference = !hasComparison(b) || m.strategyGapPp === null ? null : m.capitalUsd * m.strategyGapPp / 100;
  const windows = new Set(b.runs.map(r => r.result.startTimestamp + '/' + r.result.endTimestamp));
  const dates = windows.size > 1 ? 'Mixed dates' : 'Same dates';
  const w = m.matchedWindow;
  const reason = !w.count ? 'no complete histories' : !w.survivors ? 'no survivors' : 'all survived';
  const gap = w.assetGapPp === null ? 'N/A (' + reason + ')' : fmtPp(w.assetGapPp);
  const match = `Aligned ${w.startUtc.slice(0,10)} to ${w.endUtc.slice(0,10)} UTC: ${w.count}/${b.poolCount} complete, ${w.survivors} survivors. Buy & hold gap: ${gap}.`;
  const outlier = b.diagnostics?.topAssetOutlier;
  const sensitivity = !hasComparison(b) ? 'Full-sample buy & hold gap N/A (both groups required).' : 'Full-sample buy & hold gap ' + fmtPp(m.assetGapPp) + '.' +
    (outlier && outlier.gapWithoutOutlierPp !== null
      ? ` Without ${outlier.poolName}: ${fmtPp(outlier.gapWithoutOutlierPp)}. All runs retained.` : '');
  return { gross, pnl, ledger, difference, dates, match, sensitivity };
}
