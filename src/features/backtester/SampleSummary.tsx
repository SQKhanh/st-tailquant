import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPct, fmtPp, fmtUsd } from '@/domain/shared/format';

export function SampleSummary({ basket }: { basket: BasketBacktestResult }) {
  const m = basket.cohortMeta;
  if (!m) return null;
  const pnl = basket.runs.reduce((sum, r) => sum + r.result.netPnlUsd, 0);
  const difference = m.strategyGapPp === null ? null : m.capitalUsd * m.strategyGapPp / 100;
  const outlier = basket.diagnostics?.topAssetOutlier;
  const date = (iso: string) => iso.slice(0, 19).replace('T', ' ') + ' UTC';
  const windows = new Set(basket.runs.map(r => r.result.startTimestamp + '/' + r.result.endTimestamp));
  return (
    <div className="min-w-0 space-y-1.5 text-xs leading-relaxed text-tq-muted">
      <div>Solana backtest on {fmtUsd(m.capitalUsd)} · {basket.strategy.replaceAll('_', ' ').replace('ema', 'EMA').replace('rsi', 'RSI')} · {m.timeframe}</div>
      <h2 className="font-display tnum flex flex-wrap items-baseline gap-x-2 text-2xl font-bold leading-tight text-tq-ink-strong sm:text-[28px]">
        {fmtUsd(pnl)} net
        <span className={pnl < 0 ? 'text-base text-tq-neg' : 'text-base text-tq-pos'}>{fmtPct(basket.unbiasedNetReturnPct)}</span>
      </h2>
      <p className="text-tq-ink">
        {difference === null ? 'No survivors for comparison.' :
          <>Keeping only survivors ({basket.survivorCount}) changes modeled P&amp;L by <strong className="tnum text-tq-warn">{difference > 0 ? '+' : ''}{fmtUsd(difference)}</strong> ({fmtPp(m.strategyGapPp)}).</>}
        {' '}Fees and slippage total {fmtUsd(basket.totalCostDragUsd)}.
      </p>
      <details className="break-words">
        <summary className="cursor-pointer py-1 hover:text-tq-ink">
          {m.stale && <strong className="text-tq-warn">Stale inputs · </strong>}
          {m.partial && <strong className="text-tq-warn">Partial sample · </strong>}
          {basket.poolCount}/{m.candidateCount} included · {windows.size > 1 ? 'Mixed dates' : 'Same dates'} · Sample details
        </summary>
        <div className="space-y-1 py-1">
          <p>{m.selection}</p>
          <p>{m.skippedShortHistoryPools.length} under six bars · {m.fetchFailures.length} failed lookups · {m.sourceFailures.length} unavailable sources.
            {' '}Cash before each series and final value carried forward. Historical exit liquidity is unknown.</p>
          <p>Run {date(m.sampledAt)} · Oldest market input {date(m.oldestInputAt)}</p>
          <p>{m.executionTiming.replace('_', ' ')} · {m.feeBps ? m.feeBps + ' bps' : 'pool fee'} per side · {m.slippageMultiplier}× impact ·
            {' '}{basket.strategy === 'buy_and_hold' ? 'Full capital, no stop' : m.positionPct + '% target, ' + m.stopLossPct + '% stop'}</p>
          <p>Asset buy &amp; hold gap {m.assetGapPp === null ? 'N/A' : fmtPp(m.assetGapPp)}.
            {outlier && outlier.gapWithoutOutlierPp !== null && <> Without {outlier.poolName} it would be {fmtPp(outlier.gapWithoutOutlierPp)}. All runs retained.</>}</p>
          <p>Same bars only ({m.matchedWindow.startUtc.slice(0, 10)} – {m.matchedWindow.endUtc.slice(0, 10)} UTC) ·
            {' '}{m.matchedWindow.count} complete series, {m.matchedWindow.survivors} survivors. Buy &amp; hold gap {fmtPp(m.matchedWindow.assetGapPp)}
            {m.matchedWindow.assetGapPp === null && ' (both groups required)'}.</p>
          {m.sourceFailures.length > 0 && <p>Unavailable sources — {m.sourceFailures.join(', ')}</p>}
          {m.fetchFailures.length > 0 && <p className="break-all">Failed lookups — {m.fetchFailures.join(', ')}</p>}
          {m.skippedShortHistoryPools.length > 0 && <p className="break-all">Short histories — {m.skippedShortHistoryPools.join(', ')}</p>}
        </div>
      </details>
    </div>
  );
}
