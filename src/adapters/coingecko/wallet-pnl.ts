import { isValidBase58 } from '@/domain/shared/security';
import type { WalletHistoricalPnlSummary } from '@/domain/shared/types';
import { withTtlCache } from '../cache';
import { cgFetch } from './client';

export interface WalletBalanceEntry {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number;
  valueUsd: number;
}

export async function getWalletAnalystPnl(
  address: string
): Promise<{ data: WalletHistoricalPnlSummary | null; cached: boolean }> {
  const res = await withTtlCache<WalletHistoricalPnlSummary | null>(
    `walletpnl:${address.trim()}`,
    60_000,
    async () => {
      try {
        const raw = await cgFetch<{
          data?: {
            attributes?: {
              wallet_address?: string;
              total_realized_pnl_usd?: string | number | null;
              total_unrealized_pnl_usd?: string | number | null;
              total_tokens?: number;
              token_stats?: Array<{
                network?: string;
                address?: string;
                name?: string;
                symbol?: string;
                realized_pnl_usd?: string | number | null;
                unrealized_pnl_usd?: string | number | null;
                average_buy_price_usd?: string | number | null;
                average_sell_price_usd?: string | number | null;
                total_buy_count?: number;
                total_sell_count?: number;
                total_buy_usd?: string | number | null;
                total_sell_usd?: string | number | null;
              }>;
            };
          };
        }>(`/onchain/wallets/${encodeURIComponent(address.trim())}/pnl?networks=solana`);

        const a = raw.data?.attributes;
        if (!a) return null;

        const stats = (a.token_stats || [])
          .map((t) => ({
            network: t.network || 'solana',
            address: t.address || '',
            symbol: (t.symbol || 'TOKEN').toUpperCase(),
            name: t.name || t.symbol || 'Solana Token',
            realizedPnlUsd: Number(t.realized_pnl_usd ?? 0) || 0,
            unrealizedPnlUsd:
              t.unrealized_pnl_usd !== null && t.unrealized_pnl_usd !== undefined
                ? Number(t.unrealized_pnl_usd) || 0
                : null,
            avgBuyPriceUsd:
              t.average_buy_price_usd !== null && t.average_buy_price_usd !== undefined
                ? Number(t.average_buy_price_usd) || null
                : null,
            avgSellPriceUsd:
              t.average_sell_price_usd !== null && t.average_sell_price_usd !== undefined
                ? Number(t.average_sell_price_usd) || null
                : null,
            buyCount: Number(t.total_buy_count || 0),
            sellCount: Number(t.total_sell_count || 0),
            totalBuyUsd: Number(t.total_buy_usd || 0) || 0,
            totalSellUsd: Number(t.total_sell_usd || 0) || 0,
          }))
          .sort(
            (x, y) =>
              Math.abs(y.realizedPnlUsd) +
              Math.abs(y.unrealizedPnlUsd ?? 0) -
              (Math.abs(x.realizedPnlUsd) + Math.abs(x.unrealizedPnlUsd ?? 0))
          )
          .slice(0, 8);

        return {
          walletAddress: a.wallet_address || address.trim(),
          totalRealizedPnlUsd: Number(a.total_realized_pnl_usd ?? 0) || 0,
          totalUnrealizedPnlUsd: Number(a.total_unrealized_pnl_usd ?? 0) || 0,
          totalTokensTraded: Number(a.total_tokens ?? 0) || 0,
          tokenStats: stats,
        };
      } catch {
        return null;
      }
    }
  );
  return { data: res.data, cached: res.cached };
}

function nonnegative(value: unknown) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

export async function getWalletAnalystBalances(address: string) {
  return withTtlCache(`walletbals:v2:${address.trim()}`, 45_000, async () => {
    const raw = await cgFetch<{ data?: { attributes?: {
      wallet_address?: string; total_value_usd?: unknown; balances?: Record<string, unknown>[];
    } } }>(`/onchain/wallets/${encodeURIComponent(address.trim())}/balances?networks=solana`);
    const a = raw.data?.attributes;
    if (!Array.isArray(a?.balances) || (a.wallet_address !== undefined && a.wallet_address !== address.trim())) {
      throw new Error('Wallet balances unavailable');
    }
    const balances: WalletBalanceEntry[] = a.balances.map(b => {
      const mint = b?.token_address || b?.address;
      const amount = nonnegative(b?.amount);
      if (typeof mint !== 'string' || !isValidBase58(mint) || amount === null) {
        throw new Error('Invalid wallet balance');
      }
      return {
        mint: mint.trim(), amount,
        symbol: String(b.symbol || 'TOKEN').toUpperCase(), name: String(b.name || b.symbol || 'Solana Token'),
        priceUsd: nonnegative(b.price_usd) ?? 0, valueUsd: nonnegative(b.value_usd) ?? 0,
      };
    }).sort((x, y) => y.valueUsd - x.valueUsd);
    return { totalValueUsd: nonnegative(a.total_value_usd) ?? 0, balances };
  }, { shouldCache: r => r.balances.some(b => b.amount > 0) });
}
