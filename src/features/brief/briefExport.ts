import type { BasketBacktestResult } from '@/domain/backtest/types';
import type {
  ExecutionDepthMatrixResult,
  TokenizedStockRow,
} from '@/domain/execution/types';
import type { BreakEvenVolatilityReport, DeltaHedgedCarryReport } from '@/domain/lp/carry-hedging';
import type { LpPoolEvaluation } from '@/domain/lp/types';
import type { WalletRiskReport, WalletStressScenario } from '@/domain/portfolio/types';
import { escapeCsvCell } from '@/domain/export/serializers';
import { fmtNum, fmtPct, fmtUsd } from '@/domain/shared/format';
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

export function buildBriefMarkdownSummary(s: BriefStateView): string {
  const b = s.basket;
  const lp = s.lpTop;
  const w = s.wallet;
  return [
    '# TailQuant v12.2 — 60-Second Executive Risk Brief',
    `Generated: ${s.generatedAt} | Solana Slot: ${s.slot ?? 'N/A'}`,
    '',
    '## 1. Survivorship-Bias Audit (EMA 9/21 · 90d Daily Cohort)',
    b
      ? `- Unbiased Cohort Return: ${fmtPct(b.unbiasedNetReturnPct)} across ${b.poolCount} pools (${b.deadDelistedCount} CG delisted + collapsed)`
      : '- Cohort telemetry loading',
    b
      ? `- Survivor-Only Illusion: ${fmtPct(b.survivorOnlyNetReturnPct)} | Bias Gap: ${fmtPct(b.survivorshipBiasGapPct)}`
      : '',
    '',
    '## 2. Live Solana Execution Depth ($25K Notional)',
    s.matrix
      ? `- Deepest Pool: ${s.matrix.bestSymbol} (${
          s.matrix.rows[0]?.singleClipImpactBps !== null && s.matrix.rows[0]?.singleClipImpactBps !== undefined
            ? `${fmtNum(s.matrix.rows[0].singleClipImpactBps, 1)} bps`
            : 'UNROUTABLE'
        }) | Worst: ${s.matrix.worstSymbol} (Dispersion ${fmtNum(s.matrix.dispersionBps, 1)} bps)`
      : '- Matrix unavailable',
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
      ? `- Top Solana RWAs: ${s.topRwas.slice(0, 3).map((r) => `${r.symbol} Net Arb ${r.netArbSpreadBps?.toFixed(1) ?? '0.0'} bps`).join(' · ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBriefCsvExport(s: BriefStateView): string {
  const rows: string[][] = [['Section', 'Metric', 'Value', 'Note']];
  if (s.basket) {
    rows.push(['Survivorship', 'Unbiased Net Return', fmtPct(s.basket.unbiasedNetReturnPct), `${s.basket.poolCount} pools`]);
    rows.push(['Survivorship', 'Bias Gap', fmtPct(s.basket.survivorshipBiasGapPct), `${s.basket.deadDelistedCount} dead`]);
  }
  if (s.matrix) {
    for (const r of s.matrix.rows) {
      rows.push([
        'Execution Matrix',
        r.symbol,
        r.singleClipImpactBps !== null ? `${r.singleClipImpactBps.toFixed(1)} bps` : 'UNROUTABLE',
        r.optimalTwapImpactBps !== null
          ? `${r.optimalSlices}x TWAP saves ${fmtUsd(r.savingsUsd)}`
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
