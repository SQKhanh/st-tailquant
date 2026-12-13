import type { BasketBacktestResult } from '@/domain/backtest/types';
import type {
  ExecutionDepthMatrixResult,
  TokenizedStockRow,
} from '@/domain/execution/types';
import type { BreakEvenVolatilityReport, DeltaHedgedCarryReport } from '@/domain/lp/carry-hedging';
import type { LpPoolEvaluation } from '@/domain/lp/types';
import type { WalletRiskReport, WalletStressScenario } from '@/domain/portfolio/types';
import { escapeCsvCell } from '@/domain/export/serializers';
import { fmtNum, fmtPct, fmtPp, fmtUsd } from '@/domain/shared/format';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';

export interface BriefStateView {
  generatedAt: string;
  slot: number | null;
  basket: BasketBacktestResult | null;
  lpTop: LpPoolEvaluation | null;
  lpVolPct: number;
  lpDailyVolPct: number;
  lpVolReport?: VolatilityEstimatorReport | null;
  lpHedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  matrix: ExecutionDepthMatrixResult | null;
  topRwas: TokenizedStockRow[];
  wallet: WalletRiskReport | null;
  walletStress: WalletStressScenario[];
}

export function splitExample(matrix: BriefStateView['matrix']) {
  return matrix?.rows
    .filter(r => r.status === 'ROUTABLE' && r.singleClipImpactBps !== null &&
      r.optimalTwapImpactBps !== null && r.optimalSlices > 1 && r.savingsUsd > 0)
    .sort((a, b) => b.savingsUsd - a.savingsUsd)[0];
}

export function buildBriefMarkdownSummary(s: BriefStateView): string {
  const b = s.basket;
  const lp = s.lpTop;
  const w = s.wallet;
  const example = splitExample(s.matrix);
  const best = s.matrix?.rows.find(row => row.symbol === s.matrix?.bestSymbol);
  return [
    '# TailQuant v13.2 — 60-Second Executive Risk Brief',
    `Generated: ${s.generatedAt} | Solana Slot: ${s.slot ?? 'N/A'}`,
    '',
    '## 1. Pool selection and modeled returns',
    b?.cohortMeta ? `- Run ${b.cohortMeta.sampledAt} | ${b.strategy} | ${b.cohortMeta.timeframe} | ${fmtUsd(b.cohortMeta.capitalUsd)} | ${b.poolCount}/${b.cohortMeta.candidateCount} included | ${b.cohortMeta.fetchFailures.length} failed lookups | ${b.cohortMeta.skippedShortHistoryPools.length} short | ${b.cohortMeta.sourceFailures.length} unavailable sources | stale=${b.cohortMeta.stale}` : '',
    b?.cohortMeta ? '- ' + b.cohortMeta.selection : '',
    b?.cohortMeta ? '- Same bars only, asset gap ' + fmtPp(b.cohortMeta.matchedWindow.assetGapPp) + ' across ' + b.cohortMeta.matchedWindow.count + ' complete series.' : '',
    b ? `- Net P&L ${fmtUsd(b.runs.reduce((n, r) => n + r.result.netPnlUsd, 0))} after ${fmtUsd(b.totalCostDragUsd)} in costs` : '',
    b
      ? `- All sampled pools: ${fmtPct(b.unbiasedNetReturnPct)} across ${b.poolCount} pools (${b.deadDelistedCount} delisted)`
      : '- Cohort unavailable',
    b
      ? `- Survivors only: ${b.survivorCount > 0 ? fmtPct(b.survivorOnlyNetReturnPct) : 'N/A (0 survivors)'} | Strategy Bias Gap: ${b.survivorCount > 0 ? fmtPp(b.survivorshipBiasGapPct) : 'N/A'} | Asset B&H Gap: ${b.survivorCount > 0 ? fmtPp(b.assetSurvivorshipGapPct) : 'N/A'}`
      : '',
    '',
    '## 2. Solana execution depth ' + (s.matrix ? fmtUsd(s.matrix.orderSizeUsd) : ''),
    s.matrix
      ? `- Deepest Pool: ${s.matrix.bestSymbol} (${
          best?.singleClipImpactBps != null
            ? `${fmtNum(best.singleClipImpactBps, 1)} bps`
            : 'UNROUTABLE'
        }) | Worst: ${s.matrix.worstSymbol} (Dispersion ${fmtNum(s.matrix.dispersionBps, 1)} bps)`
      : '- Matrix unavailable',
    example ? `- ${example.symbol} in ${example.optimalSlices} clips of ${fmtUsd(example.optimalClipSizeUsd)} | Modeled impact reduction ${fmtUsd(example.savingsUsd)} | 90% drift ±${fmtUsd(example.almgrenDrift90Usd)}` : '',
    '',
    '## 3. Concentrated LP & LVR Reality (168h Realized Vol)',
    lp
      ? `- ${lp.poolName}: Range APR ${lp.effectiveRangeFeeAprPct.toFixed(1)}% vs LVR Bleed -${lp.expectedLvrCostPct.toFixed(2)}% -> Net LVR Edge ${fmtPct(lp.netClmmEdgeAfterLvrPct)} | 1st-Passage Touch Prob ${lp.firstPassageTouchProbPct.toFixed(0)}%${
          s.lpHedgedCarry
            ? ` | Break-Even σ* ${s.lpHedgedCarry.breakEvenVolPct.toFixed(1)}% | 0.5× Hedged Carry ${fmtPct(s.lpHedgedCarry.deltaHedgedCarryAprPct)}`
            : ''
        }`
      : '- LP metrics unavailable',
    '',
    '## 4. Wallet Risk & RWA Arbitrage Reality',
    w
      ? `- Clean NAV: ${fmtUsd(w.totalValueUsd)} (True Exit ${fmtUsd(w.trueExitValueUsd)}) | HHI: ${Math.round(w.hhiIndex)} | 30d β: ${w.portfolioBetaVsSol.toFixed(2)}`
      : '- Wallet unavailable',
    s.topRwas.length > 0
      ? `- Top Solana RWAs: ${s.topRwas.slice(0, 3).map((r) => `${r.symbol} Net Arb ${r.netArbSpreadBps?.toFixed(1) ?? 'N/A'} bps`).join(' · ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBriefCsvExport(s: BriefStateView): string {
  const rows: string[][] = [['Section', 'Metric', 'Value', 'Note']];
  if (s.basket) {
    const m = s.basket.cohortMeta;
    if (m) {
      rows.push(['Survivorship', 'Same bars only, asset gap', fmtPp(m.matchedWindow.assetGapPp),
        m.matchedWindow.count + ' matched, ' + m.matchedWindow.survivors + ' survivors through ' + m.matchedWindow.endUtc]);
      rows.push(['Survivorship', 'Run UTC', m.sampledAt, s.basket.strategy + ' ' + m.timeframe]);
      rows.push(['Survivorship', 'Coverage', s.basket.poolCount + '/' + m.candidateCount,
        `${m.fetchFailures.length} failed lookups, ${m.skippedShortHistoryPools.length} short, ${m.sourceFailures.length} unavailable sources, stale=${m.stale}`]);
      rows.push(['Survivorship', 'Fees and slippage USD', String(s.basket.totalCostDragUsd), 'Included in net P&L']);
      rows.push(['Survivorship', 'Net P&L USD', String(s.basket.runs.reduce((n, r) => n + r.result.netPnlUsd, 0)), 'Capital USD ' + m.capitalUsd]);
    }
    rows.push(['Survivorship', 'Sample net return', fmtPct(s.basket.unbiasedNetReturnPct), `${s.basket.poolCount} pools`]);
    rows.push(['Survivorship', 'Strategy Bias Gap', s.basket.survivorCount > 0 ? fmtPp(s.basket.survivorshipBiasGapPct) : 'N/A (0 survivors)', `${s.basket.survivorCount} survivors, ${s.basket.distressedCount} distressed including ${s.basket.deadDelistedCount} delisted`]);
    rows.push(['Survivorship', 'Asset B&H Gap', s.basket.survivorCount > 0 ? fmtPp(s.basket.assetSurvivorshipGapPct) : 'N/A (0 survivors)', 'Unweighted arithmetic mean']);
  }
  if (s.matrix) {
    rows.push(['Execution Matrix', 'Order size USD', String(s.matrix.orderSizeUsd), s.matrix.direction]);
    for (const r of s.matrix.rows) {
      rows.push([
        'Execution Matrix',
        r.symbol,
        r.singleClipImpactBps !== null ? `${r.singleClipImpactBps.toFixed(1)} bps` : 'UNROUTABLE',
        r.singleClipImpactBps !== null && r.optimalTwapImpactBps !== null
          ? `${r.optimalSlices}x TWAP modeled saving ${fmtUsd(r.savingsUsd)} | 90% drift ±${fmtUsd(r.almgrenDrift90Usd)}`
          : 'UNROUTABLE',
      ]);
    }
  }
  if (s.lpTop) {
    rows.push(['LP Planner', s.lpTop.poolName, fmtPct(s.lpTop.netClmmEdgeAfterLvrPct), `LVR -${s.lpTop.expectedLvrCostPct.toFixed(2)}% | Touch ${s.lpTop.firstPassageTouchProbPct.toFixed(0)}%`]);
  }
  if (s.wallet) {
    rows.push(['Wallet Risk', 'Clean Paper NAV', fmtUsd(s.wallet.totalValueUsd), `Exit ${fmtUsd(s.wallet.trueExitValueUsd)}`]);
  }
  return rows.map((r) => r.map((c) => escapeCsvCell(c)).join(',')).join('\n');
}
