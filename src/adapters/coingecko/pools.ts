import { decodeCandles } from './ohlcv';
import { PRESET_POOLS } from '@/domain/shared/presets';
import type { TradePrint } from '@/domain/shared/types';
import { withTtlCache } from '../cache';
import { cgFetch, mapRawPool, type RawPool } from './client';

export async function getPoolDetails(poolAddress: string, signal?: AbortSignal) {
  return withTtlCache(`pool:${poolAddress}`, 60_000, async () => {
    const res = await cgFetch<{ data: RawPool }>(
      `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`,
      signal
    );
    if (res.data?.attributes?.address !== poolAddress) throw new Error('Mismatched pool address');
    return mapRawPool(res.data);
  });
}

export async function getPoolOhlcv(
  poolAddress: string,
  timeframe: 'day' | 'hour' | 'minute' = 'hour',
  aggregate = 1,
  limit = 168,
  signal?: AbortSignal,
  currency: 'usd' | 'token' = 'usd'
) {
  const safeAgg = Math.max(1, Math.round(aggregate));
  const safeLimit = Math.max(1, Math.round(limit));
  const curParam = currency === 'token' ? '&currency=token' : '';
  const key = `ohlcv:v2:${poolAddress}:${timeframe}:${safeAgg}:${safeLimit}:${currency}`;
  return withTtlCache(key, 60_000, async () => {
    const res = await cgFetch<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${encodeURIComponent(timeframe)}?aggregate=${safeAgg}&limit=${safeLimit}${curParam}`,
      signal
    );
    return decodeCandles(res?.data?.attributes?.ohlcv_list);
  });
}

export async function getSolanaPoolsDiscovery(signal?: AbortSignal) {
  return withTtlCache('pools:discovery:v4', 60_000, async () => {
    const results = await Promise.allSettled([
      cgFetch<{ data: RawPool[] }>(
        '/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1',
        signal
      ),
      cgFetch<{ data: RawPool[] }>('/onchain/networks/solana/new_pools?page=1', signal),
      cgFetch<{ data: RawPool[] }>(
        '/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=2500&reserve_in_usd_max=80000&h24_volume_usd_min=5000&sort=h24_volume_usd_desc&page=1',
        signal
      ),
      cgFetch<{ data: RawPool[] }>(
        `/onchain/networks/solana/pools/multi/${PRESET_POOLS.map((p) => p.address).join(',')}`,
        signal
      ),
    ]);

    const names = ['trending', 'new pools', 'megafilter', 'bluechips'];
    const sourceFailures: string[] = [];
    const [trending, newPools, microLongTail, bluechips] = results.map((r, i) => {
      const list = r.status === 'fulfilled' ? r.value?.data : undefined;
      if (!Array.isArray(list) || list.some(p => !p?.attributes?.address)) {
        sourceFailures.push(names[i]);
        return [];
      }
      const category = i === 3 ? 'bluechip' : i === 0 ? 'trending' : 'new_longtail';
      return list.map(p => mapRawPool(p, category)).filter(p => i === 3 || !p.isAnomalyFlagged);
    });
    if (sourceFailures.length === names.length) throw new Error('Pool discovery unavailable');
    return { sourceFailures, bluechips, trending, newPools, microLongTail };
  });
}

export async function searchSolanaPools(query: string) {
  const clean = query.trim();
  return withTtlCache(`search:${clean.toLowerCase()}`, 45_000, async () => {
    const res = await cgFetch<{ data: RawPool[] }>(
      `/onchain/search/pools?query=${encodeURIComponent(clean)}&network=solana`
    );
    return (res.data || []).map((p) => mapRawPool(p));
  });
}

export async function getTokenPools(mint: string, signal?: AbortSignal) {
  return withTtlCache(`tokpools:${mint}`, 60_000, async () => {
    const res = await cgFetch<{ data: RawPool[] }>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?sort=h24_volume_usd_liquidity_desc&page=1`,
      signal
    );
    return (res.data || []).map((p) => mapRawPool(p));
  });
}

export async function getPoolTrades(poolAddress: string, minUsd = 100, signal?: AbortSignal) {
  const safeMinUsd = Math.max(0, Math.round(minUsd));
  return withTtlCache(`trades:${poolAddress}:${safeMinUsd}`, 45_000, async () => {
    const res = await cgFetch<{
      data: Array<{
        attributes: {
          tx_hash: string;
          block_timestamp: string;
          tx_from_address: string;
          kind: 'buy' | 'sell';
          volume_in_usd: string;
          price_from_in_usd: string;
          price_to_in_usd: string;
          is_anomalous?: boolean;
        };
      }>;
    }>(
      `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades?trade_volume_in_usd_greater_than=${safeMinUsd}`,
      signal
    );

    const prints: TradePrint[] = (res.data || []).map((item) => {
      const a = item.attributes;
      const pFrom = Number(a.price_from_in_usd || 0);
      const pTo = Number(a.price_to_in_usd || 0);
      return {
        txHash: a.tx_hash,
        timestamp: a.block_timestamp,
        trader: a.tx_from_address,
        kind: a.kind === 'buy' ? 'buy' : 'sell',
        volumeUsd: Number(a.volume_in_usd || 0) || 0,
        priceUsd: a.kind === 'buy' ? pTo || pFrom : pFrom || pTo,
        isAnomalous: Boolean(a.is_anomalous),
      };
    });
    return prints;
  });
}
