import { DEFAULT_SOLANA_RWA_MINTS } from '@/domain/shared/presets';
import type {
  RawDerivativeTicker,
  TokenizedStockRow,
  WhaleHolderSummary,
} from '@/domain/shared/types';
import { withTtlCache } from '../cache';
import { cgFetch } from './client';
import { getPoolDetails } from './pools';

export async function getBatchSolanaTokenPrices(mints: string[], freshOnly = false, requireAll = false) {
  const unique = Array.from(new Set(mints.filter(Boolean)));
  if (unique.length === 0) {
    return {} as Record<string, { priceUsd: number; marketCapUsd: number; volume24hUsd: number; change24hPct: number }>;
  }

  const out: Record<
    string,
    { priceUsd: number; marketCapUsd: number; volume24hUsd: number; change24hPct: number }
  > = {};

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));

  const results = await Promise.all(
    chunks.map((chunk) =>
      withTtlCache(`batchprice:${chunk.join(',')}`, 45_000, async () => {
        const res = await cgFetch<{
          data?: {
            attributes?: {
              token_prices?: Record<string, string>;
              market_cap_usd?: Record<string, string | null>;
              h24_volume_usd?: Record<string, string | null>;
              h24_price_change_percentage?: Record<string, string | null>;
            };
          };
        }>(
          `/onchain/simple/networks/solana/token_price/${chunk.join(',')}?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true`
        );
        return res.data?.attributes || {};
      }, { shouldCache: data => !requireAll || chunk.every(mint => {
        const p = Number(data.token_prices?.[mint]);
        return Number.isFinite(p) && p > 0;
      }) })
    )
  );

  for (const r of results) {
    if (freshOnly && r.stale) continue;
    const prices = r.data.token_prices || {};
    const mcs = r.data.market_cap_usd || {};
    const vols = r.data.h24_volume_usd || {};
    const chgs = r.data.h24_price_change_percentage || {};
    for (const [mint, pStr] of Object.entries(prices)) {
      const priceUsd = Number(pStr || 0);
      if (Number.isFinite(priceUsd) && priceUsd > 0) {
        out[mint] = {
          priceUsd,
          marketCapUsd: Number(mcs[mint] || 0) || 0,
          volume24hUsd: Number(vols[mint] || 0) || 0,
          change24hPct: Number(chgs[mint] || 0) || 0,
        };
      }
    }
  }
  return out;
}

export async function getTokenMetadataBatch(
  mints: string[]
): Promise<Record<string, { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }>> {
  const unique = Array.from(new Set(mints.filter(Boolean))).slice(0, 45);
  if (unique.length === 0) return {};
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));

  const results = await Promise.all(
    chunks.map((chunk) =>
      withTtlCache(`tokmeta:v3:${chunk.join(',')}`, 90_000, async () => {
        const raw = await cgFetch<{
          data: Array<{
            attributes: { address: string; symbol: string; name: string; total_reserve_in_usd?: string | null };
            relationships?: { top_pools?: { data?: Array<{ id?: string }> } };
          }>;
        }>(`/onchain/networks/solana/tokens/multi/${chunk.map(encodeURIComponent).join(',')}`);

        const map: Record<string, { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }> = {};
        for (const item of raw.data || []) {
          const a = item.attributes;
          const topPoolId = item.relationships?.top_pools?.data?.[0]?.id || '';
          map[a.address] = {
            symbol: a.symbol || a.address.slice(0, 6),
            name: a.name || a.symbol || a.address.slice(0, 8),
            reserveUsd: a.total_reserve_in_usd ? Number(a.total_reserve_in_usd) : null,
            topPoolAddress: topPoolId ? topPoolId.replace(/^solana_/, '') : null,
          };
        }
        return map;
      })
    )
  );
  return Object.assign({}, ...results.map((r) => r.data));
}

export async function getTokenizedStocksBoard() {
  return withTtlCache('rwa:tokenized-stocks:v4', 90_000, async () => {
    const rawRows = await cgFetch<
      Array<{
        id: string;
        symbol: string;
        name: string;
        image: string;
        current_price: number;
        market_cap: number;
        total_volume: number;
        price_change_percentage_24h: number;
      }>
    >('/coins/markets?vs_currency=usd&category=tokenized-stock&order=market_cap_desc&per_page=15&page=1');

    const rows = (rawRows || []).filter((r) => !/spacex/i.test(r.id) && !/^spc[xb]+$/i.test(r.symbol));
    const rwaMintsMap = new Map<string, string>(Object.entries(DEFAULT_SOLANA_RWA_MINTS));
    const unknownCandidates = rows.filter((r) => !rwaMintsMap.has(r.id) && /xstock|ondo/i.test(r.id));
    if (unknownCandidates.length > 0) {
      const resolved = await Promise.allSettled(
        unknownCandidates.slice(0, 4).map((c) =>
          cgFetch<{ id: string; platforms?: Record<string, string> }>(
            `/coins/${encodeURIComponent(c.id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`
          )
        )
      );
      for (const r of resolved) {
        if (r.status === 'fulfilled' && r.value.platforms?.solana) {
          rwaMintsMap.set(r.value.id, r.value.platforms.solana);
        }
      }
    }

    const rwaMints = Array.from(new Set(rows.map((r) => rwaMintsMap.get(r.id)).filter(Boolean) as string[]));
    const [onchainPrices, rwaMeta] = await Promise.all([
      getBatchSolanaTokenPrices(rwaMints).catch(() => ({} as Record<string, { priceUsd: number }>)),
      getTokenMetadataBatch(rwaMints).catch(() => ({} as Record<string, { reserveUsd: number | null }>)),
    ]);

    return rows.map((r): TokenizedStockRow => {
      const solMint = rwaMintsMap.get(r.id);
      const onchain = solMint ? onchainPrices[solMint] : undefined;
      const meta = solMint ? rwaMeta[solMint] : undefined;
      const premiumBps =
        onchain && onchain.priceUsd > 0 && r.current_price > 0
          ? ((onchain.priceUsd - r.current_price) / r.current_price) * 10_000
          : undefined;
      return {
        id: r.id,
        symbol: r.symbol.toUpperCase(),
        name: r.name,
        image: r.image,
        priceUsd: r.current_price ?? 0,
        marketCapUsd: r.market_cap ?? 0,
        volume24hUsd: r.total_volume ?? 0,
        change24hPct: r.price_change_percentage_24h ?? 0,
        solanaMint: solMint,
        solanaOnchainPriceUsd: onchain?.priceUsd,
        solanaPoolReserveUsd: meta?.reserveUsd ?? undefined,
        premiumBps,
      };
    });
  });
}

export async function getTokenTopHolders(mint: string) {
  return withTtlCache(`topholders:${mint}`, 90_000, async (): Promise<WhaleHolderSummary> => {
    const res = await cgFetch<{
      data?: { attributes?: { holders?: Array<{ rank?: number; address?: string; label?: string | null; percentage?: string | number; value?: string | number }> } };
    }>(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_holders`);
    const holders = (res.data?.attributes?.holders || []).slice(0, 10).map((h, i) => ({
      rank: Number(h.rank ?? i + 1),
      address: String(h.address || ''),
      label: h.label ?? null,
      percentage: Number(h.percentage || 0) || 0,
      valueUsd: Number(h.value || 0) || 0,
    }));
    return {
      top1Pct: holders[0]?.percentage ?? 0,
      top10Pct: holders.reduce((acc, h) => acc + h.percentage, 0),
      holders,
    };
  });
}

export async function getDerivativesTickers(signal?: AbortSignal) {
  return withTtlCache('derivatives:tickers:v1', 60_000, async () => {
    const rows = await cgFetch<RawDerivativeTicker[]>('/derivatives', signal);
    return Array.isArray(rows) ? rows : [];
  });
}

interface RawExchangeDerivativePayload {
  name?: string;
  tickers?: Array<{
    symbol?: string;
    contract_type?: string;
    last?: number;
    index?: number;
    index_basis_percentage?: number;
    funding_rate?: number;
    open_interest_usd?: number;
    converted_last?: { usd?: string | number };
    converted_volume?: { usd?: string | number };
  }>;
}

const EXPANDED_PERP_EXCHANGES = [
  { id: 'binance_futures', label: 'Binance (Futures)' },
  { id: 'bybit', label: 'Bybit (Futures)' },
  { id: 'okex_swap', label: 'OKX (Futures)' },
] as const;

export async function getExpandedPerpDerivativesTickers(
  signal?: AbortSignal
): Promise<RawDerivativeTicker[]> {
  const res = await withTtlCache('derivatives:tickers:expanded:v1', 60_000, async () => {
    const [globalRes, ...exResults] = await Promise.allSettled([
      getDerivativesTickers(signal),
      ...EXPANDED_PERP_EXCHANGES.map((ex) =>
        cgFetch<RawExchangeDerivativePayload>(
          `/derivatives/exchanges/${ex.id}?include_tickers=unexpired`,
          signal
        ).then((payload) => ({ label: payload.name || ex.label, payload }))
      ),
    ]);

    const merged: RawDerivativeTicker[] = [];
    const seen = new Set<string>();
    const pushTicker = (row: RawDerivativeTicker) => {
      if (row.contract_type !== 'perpetual' || !row.symbol) return;
      const key = `${row.market.toLowerCase()}:${row.symbol.toUpperCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push(row);
    };

    if (globalRes.status === 'fulfilled') {
      for (const t of globalRes.value.data) pushTicker(t);
    }
    for (const exRes of exResults) {
      if (exRes.status !== 'fulfilled') continue;
      const { label, payload } = exRes.value;
      for (const t of payload.tickers || []) {
        if (!t.symbol || t.contract_type !== 'perpetual') continue;
        pushTicker({
          market: label,
          symbol: t.symbol,
          price: String(t.converted_last?.usd ?? t.last ?? 0),
          index: Number(t.index ?? 0),
          basis: Number(t.index_basis_percentage ?? 0),
          funding_rate: Number(t.funding_rate ?? 0),
          open_interest: Number(t.open_interest_usd ?? 0),
          volume_24h: Number(t.converted_volume?.usd ?? 0),
          contract_type: 'perpetual',
        });
      }
    }
    return merged;
  });
  return res.data;
}

export async function getFreshSolSpotUsd() {
  return withTtlCache('cg:fresh:sol:v1', 20_000, async () => {
    try {
      const simple = await cgFetch<{ solana?: { usd?: number; last_updated_at?: number } }>(
        '/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true'
      );
      const px = Number(simple.solana?.usd || 0);
      if (px > 0) {
        return {
          priceUsd: px,
          source: 'coingecko:/simple/price?ids=solana',
          updatedAtMs: simple.solana?.last_updated_at ? simple.solana.last_updated_at * 1000 : Date.now(),
        };
      }
    } catch {
      // Fallback to deep Orca pool spot
    }
    const pool = await getPoolDetails('Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE');
    if (pool.stale) throw new Error('Fresh SOL spot unavailable');
    return { priceUsd: pool.data.basePriceUsd, source: 'coingecko:/pools/SOL-USDC', updatedAtMs: Date.now() };
  });
}
