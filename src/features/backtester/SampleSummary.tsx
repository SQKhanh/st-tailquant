import { useRouter } from 'next/navigation';
import { rememberDesk } from '@/features/shared/briefSnapshot';
import { basketEvidence } from '@/features/shared/basketEvidence';
import type { BasketBacktestResult } from '@/domain/backtest/types';
import { fmtPct, fmtPp, fmtUsd, formatSignedUsd } from '@/domain/shared/format';

export function SampleSummary({ basket, verify }: { basket: BasketBacktestResult; verify?: boolean }) {
  const router = useRouter();
  const m = basket.cohortMeta;
  if (!m) return null;
  const { pnl, ledger, difference, dates, match, sensitivity } = basketEvidence(basket, m);
  const date = (iso: string) => iso.slice(0, 19).replace('T', ' ') + ' UTC';
  return (
    <div className="w-full min-w-0 space-y-1.5 text-xs leading-relaxed text-tq-muted">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span>Solana · {fmtUsd(m.capitalUsd)} · {basket.strategy.replaceAll('_', ' ').replace('ema', 'EMA').replace('rsi', 'RSI')} · {m.timeframe} · {m.slippageMultiplier}× impact</span>
        <span>Run {date(m.sampledAt)}</span>
      </div>
      <h2 className="font-display tnum flex flex-wrap items-baseline gap-x-2 text-2xl font-bold leading-tight text-tq-ink-strong sm:text-[28px]">
        {formatSignedUsd(pnl)} net
        <span className={pnl < 0 ? 'text-base text-tq-neg' : 'text-base text-tq-pos'}>{fmtPct(basket.unbiasedNetReturnPct)}</span>
        <span className="text-xs font-normal text-tq-muted">after {fmtUsd(basket.totalCostDragUsd)} in fees and slippage</span>
      </h2>
      <p className="text-tq-ink">
        {difference === null ? basket.survivorCount === 0 ? 'No survivors for comparison.' : 'All pools survived. No distressed group to compare.' :
          <>Survivors only ({basket.survivorCount}) vs all ({basket.poolCount}): <strong className="tnum text-tq-warn">{formatSignedUsd(difference)}</strong> in modeled P&amp;L ({fmtPp(m.strategyGapPp)}).</>}
      </p>
      <p>
        {m.stale && <strong className="text-tq-warn">Stale inputs · </strong>}
        {m.partial && <strong className="text-tq-warn">Partial sample · </strong>}
        {basket.poolCount}/{m.candidateCount} included · {m.skippedShortHistoryPools.length} short · {m.fetchFailures.length} failed
        {m.sourceFailures.length > 0 && <> · {m.sourceFailures.length} source {m.sourceFailures.length === 1 ? 'issue' : 'issues'}</>} · {dates}
      </p>
      <p>{match}</p>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        {verify && <button type="button" className="inline-flex min-h-11 items-center rounded border border-tq-accent bg-tq-accent-soft px-2 font-semibold text-tq-accent hover:underline lg:min-h-7"
          onClick={() => router.push(rememberDesk('backtester', location.search, basket))}>Verify in Brief →</button>}
        <details className="min-w-0 break-words open:w-full">
          <summary className="cursor-pointer py-2.5 hover:text-tq-ink lg:py-1">Sample details</summary>
          <div className="space-y-1 py-1">
            <p className="tnum text-tq-ink">{ledger}</p>
            <p>{m.selection}</p>
            {(m.partial || m.stale) && <p>Retries may reuse pool lists for 60 seconds, historical selections for two minutes and the inactive directory for an hour. Older cached inputs are marked stale.</p>}
            <p>Survivors only: {basket.survivorCount ? fmtPct(basket.survivorOnlyNetReturnPct) : 'N/A'} net. {basket.distressedCount} distressed, including {basket.deadDelistedCount} delisted.</p>
            <p>Short means fewer than six bars. Cash before each series and final value carried forward. Historical exit liquidity is unknown.</p>
            <p>Oldest input {date(m.oldestInputAt)} · {m.executionTiming.replace('_', ' ')} · {m.feeBps ? m.feeBps + ' bps' : 'pool fee'} per side · {m.slippageMultiplier}× impact ·
              {' '}{basket.strategy === 'buy_and_hold' ? 'Full capital, no stop' : m.positionPct + '% target, 10% reserve cap, ' + m.stopLossPct + '% stop'}</p>
            <p>{sensitivity}</p>
            <p>Aligned bars: {date(m.matchedWindow.startUtc)} to {date(m.matchedWindow.endUtc)}.</p>
            {m.sourceFailures.length > 0 && <p>Source issues: {m.sourceFailures.join(', ')}</p>}
            {m.fetchFailures.length > 0 && <p className="break-all">Failed lookups: {m.fetchFailures.join(', ')}</p>}
            {m.skippedShortHistoryPools.length > 0 && <p className="break-all">Short histories: {m.skippedShortHistoryPools.join(', ')}</p>}
          </div>
        </details>
      </div>
    </div>
  );
}
