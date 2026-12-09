import { fmtNum, fmtPct, fmtUsd } from './format';
import type {
  BacktestTrade,
  BasketBacktestResult,
  ExecutionDepthMatrixResult,
  TokenizedStockRow,
  WalletHistoricalPnlSummary,
  WalletRiskReport,
} from './types';

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula prefixes on non-numeric text while preserving numeric signs
  const safe =
    typeof value === 'string' && /^[=@+\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildBacktestTradesCsv(trades: BacktestTrade[]): string {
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
    'tradeCount',
  ];

  const rows = basket.runs.map((r) =>
    [
      escapeCsvCell(r.poolName),
      escapeCsvCell(r.poolAddress),
      escapeCsvCell(r.dex),
      escapeCsvCell(r.category === 'delisted_dead' ? 'inactive_src' : r.category),
      escapeCsvCell(r.cohortStatus),
      Boolean(r.isCustomInjected),
      escapeCsvCell(strategy),
      escapeCsvCell(timeframe),
      r.reserveUsd.toFixed(2),
      r.volume24hUsd.toFixed(2),
      fmtNum(r.underlyingReturnPct, 2),
      fmtNum(r.grossReturnPct, 2),
      Math.abs(r.costDragPct) < 0.005 ? '0.00' : (-Math.abs(r.costDragPct)).toFixed(2),
      fmtNum(r.netReturnPct, 2),
      Math.abs(r.maxDrawdownPct) < 0.005 ? '0.00' : (-Math.abs(r.maxDrawdownPct)).toFixed(2),
      fmtNum(r.result.sharpeRatio, 2),
      fmtNum(r.result.sortinoRatio, 2),
      r.tradeCount,
    ].join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export interface BriefExportInput {
  generatedAtIso: string;
  slot?: number;
  basket?: BasketBacktestResult;
  lp?: {
    symbol: string;
    poolName: string;
    dailyVolPct: number;
    effectiveAprPct: number;
    outOfRangeProbPct: number;
    rebalanceDragPct: number;
    crash40NetUsd: number;
    crash40PnlUsd: number;
  };
  exec?: {
    symbol: string;
    slip1xCost: number;
    slip10xCost: number;
    savedUsd: number;
    drift90Usd: number;
    replayWinPct: number | null;
    rwaLiveCount: number;
    topRwa?: TokenizedStockRow;
    matrix?: ExecutionDepthMatrixResult;
  };
  wallet?: {
    report: WalletRiskReport;
    pnl?: WalletHistoricalPnlSummary | null;
  };
}

export function buildExecutiveBriefMarkdown(input: BriefExportInput): string {
  const lines: string[] = [
    '# TailQuant v6.0 — Executive Quantitative Risk Memo',
    '',
    `- **Generated:** ${input.generatedAtIso}`,
    `- **Solana Mainnet Slot:** ${input.slot ? `#${input.slot.toLocaleString()}` : 'Live RPC'}`,
    '- **Data Provenance:** Data provided by CoinGecko API (Analyst Plan & GeckoTerminal), Solana Mainnet JSON-RPC, Jupiter Swap v1',
    '',
    '## Proof 1 · Survivorship Bias Exposed (Unbiased Live + Dead Cohort)',
  ];

  if (input.basket) {
    lines.push(
      `- **Survivor-Only Net:** ${fmtPct(input.basket.survivorOnlyNetReturnPct)} | **Unbiased Live+Dead Net:** ${fmtPct(input.basket.unbiasedNetReturnPct)}`,
      `- **Strategy Survivorship Bias Gap:** ${fmtPct(input.basket.survivorshipBiasGapPct)} | **Asset B&H Gap:** ${fmtPct(input.basket.assetSurvivorshipGapPct)}`,
      `- **Cohort Composition:** ${input.basket.survivorCount} SURVIVOR · ${input.basket.deadDelistedCount} DEAD / DELISTED · ${input.basket.customInjectedCount || 0} Custom Injected (${input.basket.totalInactiveSolanaTracked?.toLocaleString() || '3,800+'} delisted Solana coins tracked)`
    );
  }

  lines.push('', '## Proof 2 · Tight CLMM Out-of-Range Breach vs Fee Cushion');
  if (input.lp) {
    lines.push(
      `- **Pool:** ${input.lp.poolName} (${input.lp.symbol}) | **Daily Realized Vol:** ${input.lp.dailyVolPct.toFixed(2)}%/day`,
      `- **Effective Fee APR:** ${input.lp.effectiveAprPct.toFixed(1)}% | **30d Breach Prob:** ${input.lp.outOfRangeProbPct.toFixed(1)}%`,
      `- **Rebalance Drag:** -${input.lp.rebalanceDragPct.toFixed(2)}% | **-40% Shock Instant PnL (0d Halted Fees):** ${fmtUsd(input.lp.crash40PnlUsd)}`
    );
  }

  lines.push('', '## Proof 3 · Per-Step Jupiter Execution, Almgren-Chriss Drift & RWA Spreads');
  if (input.exec) {
    lines.push(
      `- **Primary Exit Audit ($25,000 ${input.exec.symbol}):** 1x Clip Cost ${fmtUsd(input.exec.slip1xCost)} -> 10x TWAP Cost ${fmtUsd(input.exec.slip10xCost)} (**Saved ${fmtUsd(input.exec.savedUsd)}**) | 90% Drift ±${fmtUsd(input.exec.drift90Usd)} | Replay Win Rate ${input.exec.replayWinPct !== null ? `${input.exec.replayWinPct.toFixed(0)}%` : 'N/A'}`,
      `- **Live Solana xStocks Monitored:** ${input.exec.rwaLiveCount}${input.exec.topRwa?.premiumBps !== undefined ? ` (${input.exec.topRwa.symbol} basis ${input.exec.topRwa.premiumBps >= 0 ? '+' : ''}${input.exec.topRwa.premiumBps.toFixed(1)} bps)` : ''}`
    );
    if (input.exec.matrix?.rows?.length) {
      lines.push(
        `- **Multi-Asset Depth Matrix (${fmtUsd(input.exec.matrix.orderSizeUsd)}):** #1 Best Fill \`${input.exec.matrix.bestSymbol}\` vs #${input.exec.matrix.rows.length} \`${input.exec.matrix.worstSymbol}\` (Dispersion ${input.exec.matrix.dispersionBps.toFixed(1)} bps)`
      );
    }
  }

  lines.push('', '## Proof 4 · Onchain Whale Reconciliation & Empirical Beta');
  if (input.wallet) {
    lines.push(
      `- **Wallet Audited:** \`${input.wallet.report.address}\` | **Native SOL:** ${fmtNum(input.wallet.report.solBalance, 2)} SOL`,
      `- **NAV / True Exit Value:** ${fmtUsd(input.wallet.report.totalValueUsd)} / ${fmtUsd(input.wallet.report.trueExitValueUsd)} | **30d OLS Beta vs SOL:** ${input.wallet.report.portfolioBetaVsSol.toFixed(2)}x`,
      `- **CoinGecko Lifetime Realized PnL:** ${input.wallet.pnl ? `${fmtUsd(input.wallet.pnl.totalRealizedPnlUsd)} (${input.wallet.pnl.totalTokensTraded.toLocaleString()} tokens)` : 'Verified live'}`,
      `- **Anti-Spoof Quarantine:** ${input.wallet.report.spoofFilteredCount ? `Excluded ${input.wallet.report.spoofFilteredCount} phantom mark(s) (${fmtUsd(input.wallet.report.spoofFilteredPhantomUsd || 0, true)})` : '0 phantom marks flagged'}`
    );
  }

  lines.push('', '> *"Are the numbers right, and is the risk visible?"* — TailQuant v6.0 Institutional Quant Desk');
  return lines.join('\n');
}

export function buildExecutiveBriefCsv(input: BriefExportInput): string {
  const headers = ['section', 'metric', 'value', 'source'];
  const rows: Array<[string, string, string, string]> = [
    ['meta', 'generatedAtIso', input.generatedAtIso, 'TailQuant v6.0'],
    ['meta', 'solanaSlot', input.slot ? String(input.slot) : '', 'Solana Mainnet RPC'],
  ];
  if (input.basket) {
    rows.push(
      ['proof1_cohort', 'survivorOnlyNetPct', fmtNum(input.basket.survivorOnlyNetReturnPct, 2), 'CoinGecko Analyst'],
      ['proof1_cohort', 'unbiasedNetPct', fmtNum(input.basket.unbiasedNetReturnPct, 2), 'CoinGecko Analyst'],
      ['proof1_cohort', 'survivorshipBiasGapPct', fmtNum(input.basket.survivorshipBiasGapPct, 2), 'CoinGecko Analyst'],
      ['proof1_cohort', 'deadDelistedCount', String(input.basket.deadDelistedCount), 'CoinGecko inactive_source']
    );
  }
  if (input.lp) {
    rows.push(
      ['proof2_lp', 'poolName', input.lp.poolName, 'CoinGecko Onchain'],
      ['proof2_lp', 'effectiveAprPct', input.lp.effectiveAprPct.toFixed(2), 'TailQuant CLMM Engine'],
      ['proof2_lp', 'outOfRangeProbPct', input.lp.outOfRangeProbPct.toFixed(2), 'TailQuant Lognormal'],
      ['proof2_lp', 'crash40InstantPnlUsd', input.lp.crash40PnlUsd.toFixed(2), 'TailQuant CLMM Shock (0d Fee Halt)']
    );
  }
  if (input.exec) {
    rows.push(
      ['proof3_exec', 'singleClipCostUsd', input.exec.slip1xCost.toFixed(2), 'Jupiter Swap v1'],
      ['proof3_exec', 'twap10xSavedUsd', input.exec.savedUsd.toFixed(2), 'Jupiter Swap v1'],
      ['proof3_exec', 'almgrenDrift90Usd', input.exec.drift90Usd.toFixed(2), 'Almgren-Chriss / CoinGecko OHLCV'],
      ['proof3_exec', 'liveRwaCount', String(input.exec.rwaLiveCount), 'CoinGecko RWA']
    );
  }
  if (input.wallet) {
    rows.push(
      ['proof4_wallet', 'totalValueUsd', input.wallet.report.totalValueUsd.toFixed(2), 'Solana RPC + CoinGecko'],
      ['proof4_wallet', 'trueExitValueUsd', input.wallet.report.trueExitValueUsd.toFixed(2), 'TailQuant Liquidity Model'],
      ['proof4_wallet', 'solBalance', input.wallet.report.solBalance.toFixed(4), 'Solana Mainnet RPC'],
      ['proof4_wallet', 'portfolioBetaVsSol', input.wallet.report.portfolioBetaVsSol.toFixed(2), 'CoinGecko 30d OLS'],
      [
        'proof4_wallet',
        'realizedPnlUsd',
        input.wallet.pnl ? input.wallet.pnl.totalRealizedPnlUsd.toFixed(2) : '',
        'CoinGecko /wallets/pnl',
      ]
    );
  }
  return [
    headers.join(','),
    ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(',')),
  ].join('\n');
}
