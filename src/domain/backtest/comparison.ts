import type { BasketBacktestResult } from './types';

// Preserve arithmetic fields for reconciling existing JSON, but do not
// interpret the difference between a group and itself as evidence of bias.
export function hasComparison(basket: BasketBacktestResult): boolean {
  return basket.survivorCount > 0 && basket.distressedCount > 0;
}
