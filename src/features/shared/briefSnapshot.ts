import type { BasketBacktestResult } from '@/domain/backtest/types';
import type { PermalinkTabId } from '@/domain/shared/permalink';

export type BriefOrigin = 'default' | 'held' | 'missing' | 'not-ready' | 'omitted';
export const briefSources: Record<BriefOrigin, string> = {
  default: 'Default scenarios',
  held: 'Backtest held fixed',
  missing: 'Backtest snapshot unavailable',
  'not-ready': 'No loaded basket',
  omitted: 'Basket omitted',
};

// A URL identifies a handoff, never the report, session data or a wallet.
// Do not substitute a newer run when navigating to an older history entry.
interface DeskSnapshot {
  origin: BriefOrigin;
  search?: string;
  basket?: BasketBacktestResult;
}
let current: BasketBacktestResult | undefined;
let handoff: { id: string; snapshot: DeskSnapshot } | undefined;

export function updateCurrentBasket(basket?: BasketBacktestResult) {
  current = basket;
}

export function rememberDesk(tab: PermalinkTabId, search = location.search, run = current) {
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const basket = tab === 'backtester' ? run : undefined;
  const origin = tab !== 'backtester' ? 'default' : basket ? 'held' : 'not-ready';
  handoff = { id, snapshot: { search, basket, origin } };
  return '/brief?from=desk&view=' + id;
}

export function readDeskSnapshot(search = location.search): DeskSnapshot {
  const params = new URLSearchParams(search);
  if (params.get('from') !== 'desk') {
    return params.get('basket') === 'omit' ? { origin: 'omitted' } : { origin: 'default' };
  }
  return handoff && handoff.id === params.get('view') ? handoff.snapshot : { origin: 'missing' };
}

export function briefBasket(desk: DeskSnapshot, defaultBasket?: BasketBacktestResult) {
  return desk.origin === 'default' ? defaultBasket ?? null : desk.basket ?? null;
}
