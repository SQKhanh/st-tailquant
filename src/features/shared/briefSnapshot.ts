import type { BasketBacktestResult } from '@/domain/backtest/types';
import type { PermalinkTabId } from '@/domain/shared/permalink';

// The current tab owns this immutable handoff. Never put a report in the URL.
let current: BasketBacktestResult | undefined;
let handoff: { search: string; basket?: BasketBacktestResult } | undefined;

export function updateCurrentBasket(basket?: BasketBacktestResult) {
  current = basket;
}

export function rememberDesk(tab: PermalinkTabId) {
  handoff = { search: location.search, basket: tab === 'backtester' ? current : undefined };
}

export function readDeskSnapshot() {
  return new URLSearchParams(location.search).get('from') === 'desk' ? handoff : undefined;
}
