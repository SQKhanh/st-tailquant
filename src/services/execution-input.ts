import type { SolanaPoolSummary } from '@/domain/shared/types';
import { ServiceHttpError } from './telemetry';

// All three endpoints accept the same whole-dollar notional. Never relabel a
// larger quote with the smaller amount requested by the client.
export function orderNotional(value?: string | number | null): number {
  if (value == null || value === '') return 25_000;
  const raw = String(value).trim();
  if (!/^\d+$/.test(raw)) {
    throw new ServiceHttpError(400, 'Order size must be a whole dollar amount from 100 to 5,000,000');
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 100 || n > 5_000_000) {
    throw new ServiceHttpError(400, 'Order size must be a whole dollar amount from 100 to 5,000,000');
  }
  return n;
}

export const orderTiers = (orderUsd: number) =>
  Array.from(new Set([100, 1000, 5000, 25000, orderUsd])).sort((a, b) => a - b);

export function referenceForMint(
  mint: string, tokenPrice?: number | null, pool?: SolanaPoolSummary | null
) {
  if (tokenPrice != null && Number.isFinite(tokenPrice) && tokenPrice > 0) return tokenPrice;
  const price = pool?.baseMint === mint ? pool.basePriceUsd : pool?.quoteMint === mint ? pool.quotePriceUsd : null;
  return price != null && Number.isFinite(price) && price > 0 ? price : null;
}
