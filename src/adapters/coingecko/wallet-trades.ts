import type { RawPool } from './client';
import { withTtlCache } from '../cache';
import { cgFetch, mapRawPool } from './client';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export interface RawWalletTradeEntry {
  txHash: string;
  blockTimestamp: string;
  timestampSec: number;
  poolAddress: string;
  poolDex: string;
  kind: 'buy' | 'sell';
  fromTokenAddress: string;
  toTokenAddress: string;
  fromAmount: number;
  toAmount: number;
  priceFromUsd: number;
  priceToUsd: number;
  volumeUsd: number;
  isAnomalous: boolean;
}

export async function getWalletSolanaTrades(
  address: string,
  signal?: AbortSignal
): Promise<{ data: RawWalletTradeEntry[]; cached: boolean; stale: boolean; fetchedAt: number; ageSeconds: number }> {
  const clean = address.trim();
  return withTtlCache(`wallettrades:v1:${clean}`, 45_000, async () => {
    try {
      const raw = await cgFetch<{
        data?: Array<{
          attributes?: {
            pool_address?: string;
            pool_dex?: string;
            block_timestamp?: string;
            tx_hash?: string;
            kind?: string;
            from_token_address?: string;
            to_token_address?: string;
            from_token_amount?: string | number;
            to_token_amount?: string | number;
            price_from_in_usd?: string | number;
            price_to_in_usd?: string | number;
            volume_in_usd?: string | number;
            is_anomalous?: boolean;
          };
        }>;
      }>(`/onchain/networks/solana/wallets/${encodeURIComponent(clean)}/trades?page=1`);

      return (raw.data || [])
        .map((item): RawWalletTradeEntry | null => {
          const a = item.attributes;
          if (!a || !a.pool_address || !a.tx_hash || !a.block_timestamp) return null;
          const tsSec = Math.floor(Date.parse(a.block_timestamp) / 1000);
          if (!Number.isFinite(tsSec) || tsSec <= 0) return null;
          return {
            txHash: a.tx_hash,
            blockTimestamp: a.block_timestamp,
            timestampSec: tsSec,
            poolAddress: a.pool_address,
            poolDex: a.pool_dex || 'dex',
            kind: a.kind === 'sell' ? 'sell' : 'buy',
            fromTokenAddress: a.from_token_address || '',
            toTokenAddress: a.to_token_address || '',
            fromAmount: Number(a.from_token_amount || 0) || 0,
            toAmount: Number(a.to_token_amount || 0) || 0,
            priceFromUsd: Number(a.price_from_in_usd || 0) || 0,
            priceToUsd: Number(a.price_to_in_usd || 0) || 0,
            volumeUsd: Number(a.volume_in_usd || 0) || 0,
            isAnomalous: Boolean(a.is_anomalous),
          };
        })
        .filter((x): x is RawWalletTradeEntry => x !== null);
    } catch {
      return [];
    }
  }, { signal });
}

export async function getPoolsMulti(
  poolAddresses: string[],
  signal?: AbortSignal
): Promise<Record<string, SolanaPoolSummary>> {
  const unique = Array.from(new Set(poolAddresses.filter(Boolean))).slice(0, 30);
  if (unique.length === 0) return {};
  const cacheKey = `poolsmulti:v1:${unique.slice().sort().join(',')}`;
  const res = await withTtlCache(cacheKey, 60_000, async () => {
    const raw = await cgFetch<{ data?: RawPool[] }>(
      `/onchain/networks/solana/pools/multi/${unique.map(encodeURIComponent).join(',')}?include=base_token,quote_token,dex`
    );
    const out: Record<string, SolanaPoolSummary> = {};
    for (const p of raw.data || []) {
      const mapped = mapRawPool(p);
      if (mapped.address) out[mapped.address] = mapped;
    }
    return out;
  }, { signal });
  return res.data;
}
