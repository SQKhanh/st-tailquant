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

export async function getWalletAnalystBalances(address: string) {
  return withTtlCache<{ totalValueUsd: number; balances: WalletBalanceEntry[] }>(
    `walletbals:${address.trim()}`,
    45_000,
    async () => {
      try {
        const raw = await cgFetch<{
          data?: {
            attributes?: {
              total_value_usd?: string | number;
              balances?: Array<{
                token_address?: string;
                address?: string;
                symbol?: string;
                name?: string;
                amount?: string | number;
                price_usd?: string | number;
                value_usd?: string | number;
              }>;
            };
          };
        }>(`/onchain/wallets/${encodeURIComponent(address.trim())}/balances?networks=solana`);

        const a = raw.data?.attributes;
        if (!a) return { totalValueUsd: 0, balances: [] };
        const balances: WalletBalanceEntry[] = (a.balances || [])
          .map((b) => ({
            mint: String(b.token_address || b.address || '').trim(),
            symbol: String(b.symbol || 'TOKEN').toUpperCase(),
            name: String(b.name || b.symbol || 'Solana Token'),
            amount: Number(b.amount || 0) || 0,
            priceUsd: Number(b.price_usd || 0) || 0,
            valueUsd: Number(b.value_usd || 0) || 0,
          }))
          .filter((b) => Boolean(b.mint))
          .sort((x, y) => y.valueUsd - x.valueUsd);

        return { totalValueUsd: Number(a.total_value_usd || 0) || 0, balances };
      } catch {
        return { totalValueUsd: 0, balances: [] };
      }
    }
  );
}
