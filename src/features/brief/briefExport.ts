import { briefSlot, pastUtc } from '@/domain/shared/slot';
import { hasComparison } from '@/domain/backtest/comparison';
import { basketEvidence } from '@/features/shared/basketEvidence';
import { briefSources, type BriefOrigin } from '@/features/shared/briefSnapshot';
import { comparisonAvailable, matrixCoverage, splitEvidence } from '@/features/shared/executionEvidence';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import type {
  ExecutionDepthMatrixResult,
  TokenizedStockRow,
} from '@/domain/execution/types';
import type { BreakEvenVolatilityReport, DeltaHedgedCarryReport } from '@/domain/lp/carry-hedging';
import type { LpPoolEvaluation } from '@/domain/lp/types';
import { walletEvidence, walletUsd, type WalletCoverage, type WalletObservation } from '@/domain/portfolio/coverage';
import type { WalletStressScenario } from '@/domain/portfolio/types';
import { escapeCsvCell } from '@/domain/export/serializers';
import { fmtNum, fmtPct, fmtPp, fmtUsd, formatSignedUsd } from '@/domain/shared/format';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';

export interface BriefStateView {
  generatedAt: string;
  origin?: BriefOrigin;
  warnings?: string[];
  slot: number | null;
  slotObservedAtIso?: string | null;
  basket: BasketBacktestResult | null;
  lpTop: LpPoolEvaluation | null;
  lpVolPct: number;
  lpDailyVolPct: number;
  lpVolReport?: VolatilityEstimatorReport | null;
  lpHedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  matrix: ExecutionDepthMatrixResult | null;
  topRwas: TokenizedStockRow[];
  wallet: WalletObservation['report'];
  walletCoverage?: WalletCoverage;
  walletStress: WalletStressScenario[];
}

export function splitExample(matrix: BriefStateView['matrix']) {
  return matrix?.rows
    .filter(comparisonAvailable)
    .filter(r => r.optimalSlices > 1 && r.savingsUsd > 0)
    .sort((a, b) => b.savingsUsd - a.savingsUsd)[0];
}

function basketBasis(basket: BasketBacktestResult) {
  const m = basket.cohortMeta;
  if (!m) return 'Run metadata unavailable';
  const sizing = basket.strategy === 'buy_and_hold'
    ? 'Full capital, no stop' : m.positionPct + '% target, 10% reserve cap, ' + m.stopLossPct + '% stop';
  const fee = m.feeBps ? m.feeBps + ' bps' : 'pool fee';
  return [m.executionTiming.replace('_', ' '), fee + ' per side', m.slippageMultiplier + '× impact',
    sizing, 'oldest input ' + m.oldestInputAt, 'partial=' + m.partial, 'stale=' + m.stale,
    ...m.sourceFailures,
    ...(m.fetchFailures.length ? ['Failed lookups: ' + m.fetchFailures.join(', ')] : []),
    ...(m.skippedShortHistoryPools.length ? ['Short histories: ' + m.skippedShortHistoryPools.join(', ')] : []),
  ].join(' · ');
}

function briefBasis(s: BriefStateView) {
  const source = briefSources[s.origin ?? 'default'];
  return source + (!s.basket ? ' · No basket included' : '') +
    (s.warnings?.length ? ' · Incomplete or cached: ' + s.warnings.join(', ') : '');
}

const providers = 'CoinGecko API & GeckoTerminal';

function exportEvidence(s: BriefStateView) {
  // A single-clip estimate can exist even when a split cannot be compared.
  // Keep the credit and the exported rows consistent on older snapshots.
  let quoted = 0;
  const rows = s.matrix?.rows.map(row => {
    const impact = row.singleClipImpactBps;
    if (impact === null) return row;
    if (!row.unavailableReason && Number.isFinite(row.referencePriceUsd) && (row.referencePriceUsd ?? 0) > 0 &&
        Number.isFinite(impact) && impact >= 0 && impact <= 10_000 &&
        row.status === (impact > 5_000 ? 'LIQUIDITY_EXHAUSTED' : 'ROUTABLE')) {
      quoted++;
      return row;
    }
    return { ...row, status: 'UNAVAILABLE' as const, singleClipImpactBps: null,
      unavailableReason: row.unavailableReason ?? 'Quotes unavailable' as const };
  });
  const matrix = s.matrix && rows ? { ...s.matrix, rows } : null;
  const history = s.basket ? 'Historical backtest: modeled, not actual trades' : 'Backtest unavailable';
  const execution = quoted
    ? `indicative single-clip impact estimates (${quoted}/${rows?.length} markets), not fills`
    : matrix ? 'quotes unavailable' : 'quotes not included';
  return { matrix, note: history + ' · Execution matrix: Jupiter ' + execution };
}

export function buildBriefMarkdownSummary(s: BriefStateView): string {
  const { matrix, note } = exportEvidence(s);
  const rpc = briefSlot(s.slot, s.slotObservedAtIso, s.generatedAt);
  const b = s.basket;
  const sample = b?.cohortMeta && basketEvidence(b, b.cohortMeta);
  const lp = s.lpTop;
  const value = walletEvidence(s.wallet, s.walletCoverage);
  const w = value.full;
  const example = splitExample(matrix);
  const evidence = example && splitEvidence(example);
  const best = matrix?.rows.find(row => row.symbol === matrix?.bestSymbol);
  const worst = matrix?.rows.find(row => row.symbol === matrix?.worstSymbol);
  return [
    '# TailQuant v13.2 — 60-Second Executive Risk Brief',
    `Generated: ${pastUtc(s.generatedAt) ?? 'N/A'} | Solana Slot: ${rpc.slot ?? 'N/A'} · ${rpc.note}`,
    '',
    briefBasis(s),
    'Market data where available: ' + providers + ' · ' + note,
    '## 1. Pool selection and modeled returns',
    b?.cohortMeta ? `- Run ${b.cohortMeta.sampledAt} | ${b.strategy} | ${b.cohortMeta.timeframe} | ${fmtUsd(b.cohortMeta.capitalUsd)} | ${b.poolCount}/${b.cohortMeta.candidateCount} included | ${b.cohortMeta.fetchFailures.length} failed lookups | ${b.cohortMeta.skippedShortHistoryPools.length} short | ${b.cohortMeta.sourceFailures.length} source issues | stale=${b.cohortMeta.stale}` : '',
    b ? '- ' + basketBasis(b) : '',
    b?.cohortMeta ? '- ' + b.cohortMeta.selection : '',
    sample ? '- ' + sample.ledger : '',
    sample ? '- ' + sample.dates + ' · ' + sample.match + ' ' + sample.sensitivity : '',
    sample ? '- Survivors minus all, modeled P&L: ' + (sample.difference === null ? 'N/A (both groups required)' : formatSignedUsd(sample.difference)) : '',
    b && sample ? `- Net P&L ${formatSignedUsd(sample.pnl)} after ${fmtUsd(b.totalCostDragUsd)} in costs` : '',
    b
      ? `- All sampled pools: ${fmtPct(b.unbiasedNetReturnPct)} across ${b.poolCount} pools (${b.deadDelistedCount} delisted)`
      : '- Cohort unavailable',
    b
      ? `- Survivors only: ${b.survivorCount > 0 ? fmtPct(b.survivorOnlyNetReturnPct) : 'N/A (0 survivors)'} | Strategy Bias Gap: ${hasComparison(b) ? fmtPp(b.survivorshipBiasGapPct) : 'N/A'} | Asset B&H Gap: ${hasComparison(b) ? fmtPp(b.assetSurvivorshipGapPct) : 'N/A'}`
      : '',
    '',
    '## 2. Solana execution depth ' + (matrix ? fmtUsd(matrix.orderSizeUsd) : ''),
    matrix && best?.singleClipImpactBps != null
      ? `- Lowest measured impact: ${matrix.bestSymbol} (${fmtNum(best.singleClipImpactBps, 1)} bps)` +
        (worst?.singleClipImpactBps != null ? ' | Highest: ' + worst.symbol : '')
      : '- No measured comparison',
    ...(matrix?.rows ?? []).filter(r => r.singleClipImpactBps === null)
      .map(r => '- ' + r.symbol + ': ' + (r.unavailableReason ?? 'UNROUTABLE')),
    matrix ? '- ' + matrix.direction.toUpperCase() + ' · ' + matrixCoverage(matrix) : '',
    evidence ? '- ' + evidence.summary + ' · ' + evidence.basis : '',
    ...(matrix?.rows ?? []).filter(comparisonAvailable)
      .filter(r => r.savingsUsd < 0)
      .map(r => '- Higher impact: ' + splitEvidence(r).summary),
    evidence ? '- Advantage at drift bounds: ' + evidence.range + '. ' + evidence.caveat :
      matrix ? '- No comparable split shows lower modeled impact.' : '',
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
      ? `- Clean NAV: ${value.amount} (True Exit ${walletUsd(w.trueExitValueUsd)}) | HHI: ${Math.round(w.hhiIndex)} | 30d β: ${w.portfolioBetaVsSol.toFixed(2)}`
      : '- ' + value.label + ': ' + value.amount + ' · ' + value.note,
    s.topRwas.length > 0
      ? `- Top Solana RWAs: ${s.topRwas.slice(0, 3).map((r) => `${r.symbol} Net Arb ${r.netArbSpreadBps?.toFixed(1) ?? 'N/A'} bps`).join(' · ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBriefCsvExport(s: BriefStateView): string {
  const { matrix, note } = exportEvidence(s);
  const rpc = briefSlot(s.slot, s.slotObservedAtIso, s.generatedAt);
  const rows: string[][] = [['Section', 'Metric', 'Value', 'Note']];
  rows.push(['Brief', 'Generated UTC', pastUtc(s.generatedAt) ?? 'N/A', `Solana slot ${rpc.slot ?? 'N/A'} · ${rpc.note}`]);
  rows.push(['Brief', 'Backtest source', briefBasis(s), 'Modeled results, not guaranteed fills']);
  rows.push(['Brief', 'Data sources', providers, 'Market data where available · ' + note]);
  if (s.basket) {
    const m = s.basket.cohortMeta;
    if (m) {
      const sample = basketEvidence(s.basket, m);
      rows.push(['Survivorship', 'Same bars only, asset gap', fmtPp(m.matchedWindow.assetGapPp), sample.match]);
      rows.push(['Survivorship', 'Aligned UTC', m.matchedWindow.startUtc, m.matchedWindow.endUtc]);
      rows.push(['Survivorship', 'Window sensitivity', sample.dates, sample.sensitivity]);
      rows.push(['Survivorship', 'Survivors minus all USD', String(sample.difference ?? 'N/A'), 'Both groups required']);
      rows.push(['Survivorship', 'Selection', m.selection, basketBasis(s.basket)]);
      rows.push(['Survivorship', 'Run UTC', m.sampledAt, s.basket.strategy + ' ' + m.timeframe]);
      rows.push(['Survivorship', 'Coverage', s.basket.poolCount + '/' + m.candidateCount,
        `${m.fetchFailures.length} failed lookups, ${m.skippedShortHistoryPools.length} short, ${m.sourceFailures.length} source issues, stale=${m.stale}`]);
      rows.push(['Survivorship', 'Gross P&L USD', String(sample.gross), 'Before fees and slippage']);
      rows.push(['Survivorship', 'Fees USD', String(s.basket.totalFeeDragUsd), 'Modeled cost']);
      rows.push(['Survivorship', 'Slippage USD', String(s.basket.totalSlippageDragUsd), m.slippageMultiplier + '× impact']);
      rows.push(['Survivorship', 'Fees and slippage USD', String(s.basket.totalCostDragUsd), 'Included in net P&L']);
      rows.push(['Survivorship', 'Net P&L USD', String(sample.pnl), 'Capital USD ' + m.capitalUsd]);
    }
    rows.push(['Survivorship', 'Sample net return', fmtPct(s.basket.unbiasedNetReturnPct), `${s.basket.poolCount} pools`]);
    rows.push(['Survivorship', 'Strategy Bias Gap', hasComparison(s.basket) ? fmtPp(s.basket.survivorshipBiasGapPct) : 'N/A (both groups required)', `${s.basket.survivorCount} survivors, ${s.basket.distressedCount} distressed including ${s.basket.deadDelistedCount} delisted`]);
    rows.push(['Survivorship', 'Asset B&H Gap', hasComparison(s.basket) ? fmtPp(s.basket.assetSurvivorshipGapPct) : 'N/A (both groups required)', 'Unweighted arithmetic mean']);
  }
  if (matrix) {
    rows.push(['Execution Matrix', 'Order size USD', String(matrix.orderSizeUsd), matrix.direction + ' · ' + matrixCoverage(matrix)]);
    for (const r of matrix.rows) {
      const comparison = comparisonAvailable(r);
      const evidence = comparison && r.optimalSlices > 1 ? splitEvidence(r) : undefined;
      rows.push([
        'Execution Matrix',
        r.symbol,
        r.singleClipImpactBps !== null ? `${r.singleClipImpactBps.toFixed(1)} bps` : r.unavailableReason ?? 'UNROUTABLE',
        evidence ? `${evidence.summary} · ${evidence.basis} · Advantage at drift bounds: ${evidence.range}`
          : comparison ? 'One clip, no split modeled'
            : 'N/A: ' + (r.unavailableReason ?? (r.status === 'ROUTABLE' ? 'incomplete quote' : r.status)),
      ]);
    }
  }
  if (s.lpTop) {
    rows.push(['LP Planner', s.lpTop.poolName, fmtPct(s.lpTop.netClmmEdgeAfterLvrPct), `LVR -${s.lpTop.expectedLvrCostPct.toFixed(2)}% | Touch ${s.lpTop.firstPassageTouchProbPct.toFixed(0)}%`]);
  }
  const wallet = walletEvidence(s.wallet, s.walletCoverage);
  rows.push(['Wallet Risk', wallet.label, wallet.amount,
    wallet.full ? 'Exit ' + walletUsd(wallet.full.trueExitValueUsd) : wallet.note]);
  return rows.map((r) => r.map((c) => escapeCsvCell(c)).join(',')).join('\n');
}
