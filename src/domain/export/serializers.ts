import { walletEvidence, walletUsd, type WalletObservation } from '../portfolio/coverage';
import { briefSlot, pastUtc } from '../shared/slot';
import { hasComparison } from '../backtest/comparison';
import type { BacktestTrade, BasketBacktestResult, SingleRunMeta } from '../backtest/types';
import type { ExecutionDepthMatrixResult, TokenizedStockRow } from '../execution/types';
import type { WalletExecutionForensicsReport } from '../execution/forensics';
import type { WalletHistoricalPnlSummary } from '../portfolio/types';
import { fmtNum, fmtPct, fmtPp, fmtUsd, formatPoolCategoryLabel } from '../shared/format';

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const isPureNumericToken = /^-?\d+(?:\.\d+)?$/.test(raw);
  const safe =
    typeof value === 'string' && !isPureNumericToken && /^\s*[=+\-@]|^[\t\r]/.test(raw)
      ? `'${raw}`
      : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildBacktestTradesCsv(trades: BacktestTrade[], meta?: SingleRunMeta, stale?: boolean): string {
  const headers = [
    'id',
    'poolName',
    'poolAddress',
    'entryIso',
    'exitIso',
    'entryPrice',
    'exitPrice',
    'sizeUsd',
    'grossPnlUsd',
    'feeUsd',
    'slippageUsd',
    'netPnlUsd',
    'netReturnPct',
    'exitReason',
    'barsHeld',
    ...(meta ? ['requestedInterval', 'actualInterval', 'limit', 'fallback', 'stale'] : []),
  ];
  const rows = trades.map((t) =>
    [
      t.id,
      escapeCsvCell(t.poolName || ''),
      escapeCsvCell(t.poolAddress || ''),
      escapeCsvCell(t.entryIso),
      escapeCsvCell(t.exitIso),
      t.entryPrice,
      t.exitPrice,
      t.sizeUsd.toFixed(2),
      t.grossPnlUsd.toFixed(4),
      t.feeUsd.toFixed(4),
      t.slippageUsd.toFixed(4),
      t.netPnlUsd.toFixed(4),
      t.netReturnPct.toFixed(3),
      escapeCsvCell(t.exitReason),
      t.barsHeld,
      ...(meta ? [meta.requested.aggregate + meta.requested.timeframe[0], meta.actual.aggregate + meta.actual.timeframe[0],
        meta.actual.limit, meta.fallback ?? '', stale] : []),
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function buildCohortSummaryCsv(
  basket: BasketBacktestResult,
  strategy: string,
  timeframe: string
): string {
  const headers = [
    'poolName',
    'poolAddress',
    'dex',
    'tier',
    'cohortStatus',
    'customInjected',
    'strategy',
    'timeframe',
    'reserveUsd',
    'volume24hUsd',
    'assetReturnPct',
    'grossReturnPct',
    'costDragPct',
    'netReturnPct',
    'maxDrawdownPct',
    'sharpeRatio',
    'sortinoRatio',
    'tradeCount', 'bars', 'startUtc', 'endUtc', 'ohlcvSource', 'sampledAt', 'assetGapPp', 'strategyGapPp',
    'netPnlUsd', 'included', 'candidates', 'shortHistories', 'failedLookups', 'stale', 'partial',
    'grossPnlUsd', 'feeUsd', 'slippageUsd', 'slippageMultiplier', 'sourceIssues',
  ];
  const rows = basket.runs.map((r) =>
    [
      escapeCsvCell(r.poolName),
      escapeCsvCell(r.poolAddress),
      escapeCsvCell(r.dex),
      escapeCsvCell(formatPoolCategoryLabel(r.category)),
      escapeCsvCell(r.cohortStatus),
      Boolean(r.isCustomInjected),
      escapeCsvCell(strategy),
      escapeCsvCell(timeframe),
      r.reserveUsd.toFixed(2),
      r.volume24hUsd.toFixed(2),
      r.underlyingReturnPct,
      r.grossReturnPct,
      Math.abs(r.costDragPct) < 0.005 ? '0.00' : (-Math.abs(r.costDragPct)).toFixed(2),
      r.netReturnPct,
      Math.abs(r.maxDrawdownPct) < 0.005 ? '0.00' : (-Math.abs(r.maxDrawdownPct)).toFixed(2),
      r.result.sharpeRatio.toFixed(2),
      r.result.sortinoRatio.toFixed(2),
      r.tradeCount, r.result.barCount,
      new Date(r.result.startTimestamp * 1000).toISOString(),
      new Date(r.result.endTimestamp * 1000).toISOString(),
      r.isInactiveSource ? 'token' : 'pool', basket.cohortMeta?.sampledAt ?? '',
      hasComparison(basket) ? basket.assetSurvivorshipGapPct : 'N/A',
      hasComparison(basket) ? basket.survivorshipBiasGapPct : 'N/A',
      r.result.netPnlUsd, basket.poolCount, basket.cohortMeta?.candidateCount ?? '',
      basket.cohortMeta?.skippedShortHistoryPools.length ?? '', basket.cohortMeta?.fetchFailures.length ?? '',
      basket.cohortMeta?.stale ?? '', basket.cohortMeta?.partial ?? '',
      r.result.grossPnlUsd, r.result.feeDragUsd, r.result.slippageDragUsd, basket.cohortMeta?.slippageMultiplier ?? '',
      escapeCsvCell(basket.cohortMeta?.sourceFailures.join('; ')),
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export interface BriefExportInput {
  generatedAtIso: string;
  slot?: number | null;
  slotObservedAtIso?: string | null;
  basket?: BasketBacktestResult;
  lp?: {
    symbol: string;
    poolName: string;
    dailyVolPct: number;
    effectiveAprPct: number;
    outOfRangeProbPct: number;
    firstPassageTouchProbPct?: number;
    expectedLvrCostPct?: number;
    rebalanceDragPct: number;
    crash40NetUsd: number;
    crash40PnlUsd: number;
  };
  exec?: {
    symbol: string;
    slip1xCost: number;
    slip10xCost: number;
    savedUsd: number | null;
    drift90Usd: number;
    replayWinPct: number | null;
    rwaLiveCount: number;
    topRwa?: TokenizedStockRow;
    matrix?: ExecutionDepthMatrixResult;
  };
  wallet?: Partial<WalletObservation> & { pnl?: WalletHistoricalPnlSummary | null };
}

export function buildExecutiveBriefMarkdown(input: BriefExportInput): string {
  const rpc = briefSlot(input.slot, input.slotObservedAtIso, input.generatedAtIso);
  const lines: string[] = [
    '# TailQuant v13.2 — Executive Quantitative Risk Memo',
    '',
    `- **Generated:** ${pastUtc(input.generatedAtIso) ?? 'N/A'}`,
    `- **Solana Mainnet Slot:** ${rpc.slot === null ? 'N/A' : '#' + rpc.slot.toLocaleString()} · ${rpc.note}`,
    '- **Data Provenance:** Data provided by CoinGecko API (Analyst Plan & GeckoTerminal), Solana Mainnet JSON-RPC, Jupiter Swap v1',
    '',
    '## Proof 1 · Survivors vs All Sampled Pools',
  ];

  if (input.basket) {
    const hasSurvivors = input.basket.survivorCount > 0;
    const stratGapTxt = hasComparison(input.basket) ? fmtPp(input.basket.survivorshipBiasGapPct) : hasSurvivors ? 'N/A (all survived)' : 'N/A (0 survivors)';
    const assetGapTxt = hasComparison(input.basket) ? fmtPp(input.basket.assetSurvivorshipGapPct) : hasSurvivors ? 'N/A (all survived)' : 'N/A (0 survivors)';
    const outlier = input.basket.diagnostics?.topAssetOutlier;
    lines.push(
      `- **Survivor-Only Net:** ${hasSurvivors ? fmtPct(input.basket.survivorOnlyNetReturnPct) : 'N/A'} | **All Sampled Pools Net:** ${fmtPct(input.basket.unbiasedNetReturnPct)}`,
      `- **Strategy Survivorship Bias Gap:** ${stratGapTxt} | **Asset B&H Gap:** ${assetGapTxt}`,
      `- **Cohort Composition:** ${input.basket.survivorCount} SURVIVOR · ${input.basket.deadDelistedCount} DEAD / DELISTED · ${input.basket.customInjectedCount || 0} Custom Injected`
    );
    if (outlier && Math.abs(outlier.impactOnGapPp) >= 10 && outlier.gapWithoutOutlierPp !== null) {
      lines.push(
        `- **Outlier Attribution (Unweighted Mean Preserved):** \`${outlier.poolName}\` (${fmtPct(outlier.underlyingReturnPct)}) shifts Asset B&H Gap by ${fmtPp(outlier.impactOnGapPp)} (ex-outlier: ${fmtPp(outlier.gapWithoutOutlierPp)})`
      );
    }
  }

  lines.push('', '## Proof 2 · Tight CLMM First-Passage Breach, LVR Bleed & Fee Halt');
  if (input.lp) {
    const lvrVal = Math.max(0, input.lp.expectedLvrCostPct ?? 0);
    const rebalVal = Math.max(0, input.lp.rebalanceDragPct);
    const lvrTxt = lvrVal < 0.005 ? '0.00%' : `-${lvrVal.toFixed(2)}%`;
    const rebalTxt = rebalVal < 0.005 ? '0.00%' : `-${rebalVal.toFixed(2)}%`;
    lines.push(
      `- **Pool:** ${input.lp.poolName} (${input.lp.symbol}) | **Daily Realized Vol:** ${input.lp.dailyVolPct.toFixed(2)}%/day`,
      `- **Terminal Out-of-Range / First-Passage Touch:** ${input.lp.outOfRangeProbPct.toFixed(1)}% / ${(input.lp.firstPassageTouchProbPct ?? input.lp.outOfRangeProbPct).toFixed(1)}%`,
      `- **LVR Arbitrage Bleed:** ${lvrTxt} | **Rebalance Drag:** ${rebalTxt} | **-40% Shock Instant PnL (0d Halted Fees):** ${fmtUsd(input.lp.crash40PnlUsd)}`
    );
  }

  lines.push('', '## Proof 3 · Per-Step Jupiter Execution, Almgren-Chriss Drift & RWA Spreads');
  if (input.exec) {
    lines.push(
      `- **Primary Exit Audit ($25,000 ${input.exec.symbol}):** 1x Clip Cost ${fmtUsd(input.exec.slip1xCost)} -> 10x TWAP Cost ${fmtUsd(input.exec.slip10xCost)} (**Impact advantage ${input.exec.savedUsd === null ? 'N/A' : fmtUsd(input.exec.savedUsd)}**) | 90% Drift ±${fmtUsd(input.exec.drift90Usd)}`,
      `- **Live Solana xStocks Monitored:** ${input.exec.rwaLiveCount}${input.exec.topRwa?.premiumBps !== undefined ? ` (${input.exec.topRwa.symbol} gross ${input.exec.topRwa.premiumBps.toFixed(1)} bps, net arb ${input.exec.topRwa.netArbSpreadBps?.toFixed(1) ?? '0.0'} bps)` : ''}`
    );
    if (input.exec.matrix?.rows?.length) {
      lines.push(
        `- **Multi-Asset Depth Matrix (${fmtUsd(input.exec.matrix.orderSizeUsd)}):** #1 Best Fill \`${input.exec.matrix.bestSymbol}\` vs #${input.exec.matrix.rows.length} \`${input.exec.matrix.worstSymbol}\` (Dispersion ${input.exec.matrix.dispersionBps.toFixed(1)} bps)`
      );
    }
  }

  lines.push('', '## Proof 4 · Onchain Whale Reconciliation & Empirical Beta');
  const { full: report, ...summary } = walletEvidence(input.wallet?.report, input.wallet?.coverage);
  if (input.wallet && report) {
    lines.push(
      `- **Wallet Audited:** \`${report.address}\` | **SOL incl. wrapped:** ${report.solBalance} SOL`,
      `- **NAV / True Exit Value:** ${walletUsd(report.totalValueUsd)} / ${walletUsd(report.trueExitValueUsd)} | **30d OLS Beta vs SOL:** ${report.portfolioBetaVsSol.toFixed(2)}x`,
      `- **CoinGecko Lifetime Realized PnL:** ${input.wallet.pnl ? `${fmtUsd(input.wallet.pnl.totalRealizedPnlUsd)} (${input.wallet.pnl.totalTokensTraded.toLocaleString()} tokens)` : 'Unavailable'}`,
      `- **Anti-Spoof Quarantine:** ${report.spoofFilteredCount ? `Excluded ${report.spoofFilteredCount} phantom mark(s) (${fmtUsd(report.spoofFilteredPhantomUsd || 0, true)})` : '0 phantom marks flagged'}`
    );
  } else lines.push('- ' + summary.label + ': ' + summary.amount + ' · ' + summary.note);

  if (!report && input.wallet?.report?.spoofFilteredCount) lines.push('- Excluded ' + input.wallet.report.spoofFilteredCount + ' phantom mark(s)');
  lines.push('', '> *"Are the numbers right, and is the risk visible?"* — TailQuant v13.2 Institutional Quant Desk');
  return lines.join('\n');
}

export function buildExecutiveBriefCsv(input: BriefExportInput): string {
  const rpc = briefSlot(input.slot, input.slotObservedAtIso, input.generatedAtIso);
  const headers = ['section', 'metric', 'value', 'source'];
  const rows: Array<[string, string, string, string]> = [
    ['meta', 'generatedAtIso', pastUtc(input.generatedAtIso) ?? 'N/A', 'TailQuant v13.2'],
    ['meta', 'solanaSlot', String(rpc.slot ?? 'N/A'), 'Solana Mainnet RPC · ' + rpc.note],
  ];
  if (input.basket) {
    const hasSurvivors = input.basket.survivorCount > 0;
    rows.push(
      ['proof1_cohort', 'survivorOnlyNetPct', hasSurvivors ? fmtNum(input.basket.survivorOnlyNetReturnPct, 2) : 'N/A', 'CoinGecko Analyst'],
      ['proof1_cohort', 'sampledNetPct', fmtNum(input.basket.unbiasedNetReturnPct, 2), 'CoinGecko Analyst'],
      ['proof1_cohort', 'survivorshipBiasGapPp', hasComparison(input.basket) ? fmtNum(input.basket.survivorshipBiasGapPct, 2) : 'N/A', 'CoinGecko Analyst'],
      ['proof1_cohort', 'assetSurvivorshipGapPp', hasComparison(input.basket) ? fmtNum(input.basket.assetSurvivorshipGapPct, 2) : 'N/A', 'CoinGecko Analyst'],
      ['proof1_cohort', 'deadDelistedCount', String(input.basket.deadDelistedCount), 'CoinGecko inactive_source']
    );
  }
  if (input.lp) {
    rows.push(
      ['proof2_lp', 'poolName', input.lp.poolName, 'CoinGecko Onchain'],
      ['proof2_lp', 'effectiveAprPct', input.lp.effectiveAprPct.toFixed(2), 'TailQuant CLMM Engine'],
      ['proof2_lp', 'firstPassageTouchProbPct', (input.lp.firstPassageTouchProbPct ?? input.lp.outOfRangeProbPct).toFixed(2), 'Reflection Principle'],
      ['proof2_lp', 'expectedLvrCostPct', (input.lp.expectedLvrCostPct ?? 0).toFixed(2), 'Milionis et al. LVR'],
      ['proof2_lp', 'crash40InstantPnlUsd', input.lp.crash40PnlUsd.toFixed(2), 'TailQuant CLMM Shock (0d Fee Halt)']
    );
  }
  if (input.exec) {
    rows.push(
      ['proof3_exec', 'singleClipCostUsd', input.exec.slip1xCost.toFixed(2), 'Jupiter Swap v1'],
      ['proof3_exec', 'twap10xSavedUsd', input.exec.savedUsd?.toFixed(2) ?? 'N/A', 'Jupiter Swap v1; negative means higher impact'],
      ['proof3_exec', 'almgrenDrift90Usd', input.exec.drift90Usd.toFixed(2), 'Almgren-Chriss / CoinGecko OHLCV'],
      ['proof3_exec', 'liveRwaCount', String(input.exec.rwaLiveCount), 'CoinGecko RWA']
    );
  }
  const { full: report, ...summary } = walletEvidence(input.wallet?.report, input.wallet?.coverage);
  if (input.wallet && report) {
    rows.push(
      ['proof4_wallet', 'totalValueUsd', String(report.totalValueUsd), 'Solana RPC + CoinGecko'],
      ['proof4_wallet', 'trueExitValueUsd', String(report.trueExitValueUsd), 'TailQuant Liquidity Model'],
      ['proof4_wallet', 'solBalance', String(report.solBalance), 'Solana Mainnet RPC, incl. wrapped'],
      ['proof4_wallet', 'portfolioBetaVsSol', report.portfolioBetaVsSol.toFixed(2), 'CoinGecko 30d OLS'],
      ['proof4_wallet', 'realizedPnlUsd', input.wallet.pnl ? input.wallet.pnl.totalRealizedPnlUsd.toFixed(2) : '', 'CoinGecko /wallets/pnl']
    );
  } else rows.push(['proof4_wallet', summary.label, summary.amount, summary.note]);
  const prior = input.wallet?.report;
  if (!input.wallet?.coverage && prior && !prior.rpcDegraded && prior.solBalance && prior.solBalance > 0)
    rows.push(['proof4_wallet', 'solBalance', prior.solBalance.toFixed(4), 'Legacy observation, coverage unknown']);
  return [headers.join(','), ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))].join('\n');
}

export function buildWalletForensicsCsv(report: WalletExecutionForensicsReport): string {
  const headers = [
    'timestampIso',
    'poolName',
    'poolDex',
    'kind',
    'volumeUsd',
    'fillPriceUsd',
    'benchmarkPriceUsd',
    'shortfallBps',
    'shortfallUsd',
    'estimatedSaved4xUsd',
    'benchmarkSource',
    'txHash',
  ];
  const rows = report.fills.map((f) =>
    [
      f.timestampIso,
      f.poolName,
      f.poolDex,
      f.kind,
      f.volumeUsd.toFixed(2),
      f.fillPriceUsd.toFixed(6),
      f.benchmarkPriceUsd.toFixed(6),
      f.shortfallBps.toFixed(1),
      f.shortfallUsd.toFixed(2),
      f.estimatedSaved4xUsd.toFixed(2),
      f.benchmarkSource,
      f.txHash,
    ]
      .map((c) => escapeCsvCell(c))
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
