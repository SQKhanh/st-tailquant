import { withTtlCache } from './cache';
import { sortAndCleanOhlcv } from './backtest';
import { DEAD_COHORT_SEED_MINTS, PRESET_POOLS } from './presets';
import type { RawDerivativeTicker } from './derivatives';
import type {
  OhlcvBar,
  SolanaPoolSummary,
  TokenizedStockRow,
  TradePrint,
  WalletHistoricalPnlSummary,
  WhaleHolderSummary,
} from './types';

function getCgConfig() {
  if (typeof window !== 'undefined') {
    throw new Error('CoinGecko Analyst client cannot run in browser');
  }
  const key = process.env.COINGECKO_API_KEY || '';
  const tier = (process.env.COINGECKO_API_TIER || 'pro').toLowerCase();
  const baseUrl =
    tier === 'demo' ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3';
  const headerName = tier === 'demo' ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key';
  return { key, tier, baseUrl, headerName };
}

async function cgFetch<T>(path: string): Promise<T> {
  const { key, baseUrl, headerName } = getCgConfig();
  if (!key) {
    throw new Error('COINGECKO_API_KEY is not configured in server environment');
  }
  const res = await fetch(`${baseUrl}${path}`, {
    signal: AbortSignal.timeout(12_000),
    headers: {
      [headerName]: key,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status} on ${path.split('?')[0]}`);
  }
  return (await res.json()) as T;
}

function inferFeeTierBps(name: string, dex: string): number {
  const pctMatch = name.match(/(\d+(?:\.\d+)?)%/);
  if (pctMatch) {
    const bps = Math.round(Number(pctMatch[1]) * 100);
    if (bps > 0 && bps <= 500) return bps;
  }
  const isMajorStablePair = /^(?:W?SOL|USDC|USDT)\s*\/\s*(?:W?SOL|USDC|USDT)$/i.test(name.trim());
  if (dex.includes('meteora') && isMajorStablePair) return 2;
  if (dex.includes('orca')) return 4;
  if (dex.includes('raydium-clmm')) return 5;
  if (dex.includes('meteora')) return 10;
  if (dex.includes('raydium')) return 25;
  if (dex.includes('pump')) return 25;
  return 25;
}

function detectPoolAnomaly(name: string, reserveUsd: number, volume24hUsd: number): {
  flagged: boolean;
  reason?: string;
} {
  // Check non-ASCII / Cyrillic / Armenian homoglyph characters often used in USDT/SOL spoofs
  if (/[^\x20-\x7E]/.test(name) && /[А-Яа-яԱ-Ֆա-ֆ]/.test(name)) {
    return { flagged: true, reason: 'Homoglyph / spoofed token ticker detected' };
  }
  if (reserveUsd > 100_000 && volume24hUsd < Math.min(100, reserveUsd * 0.0001)) {
    return {
      flagged: true,
      reason: 'Zero/near-zero 24h trading volume relative to >$100K reserve (phantom liquidity)',
    };
  }
  if (reserveUsd > 100_000_000 && volume24hUsd < reserveUsd * 0.01) {
    return {
      flagged: true,
      reason: 'Anomalous reserve-to-volume ratio (> $100M reserve, < 1% daily turnover)',
    };
  }
  return { flagged: false };
}

interface RawPool {
  id: string;
  attributes: {
    address: string;
    name: string;
    pool_created_at?: string | null;
    base_token_price_usd?: string | null;
    quote_token_price_usd?: string | null;
    reserve_in_usd?: string | null;
    volume_usd?: { h24?: string; h1?: string };
    price_change_percentage?: { h24?: string; h1?: string };
    transactions?: { h24?: { buys?: number; sells?: number } };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function mapRawPool(
  p: RawPool,
  category?: SolanaPoolSummary['category']
): SolanaPoolSummary {
  const attr = p.attributes || ({} as RawPool['attributes']);
  const name = attr.name || 'UNKNOWN / SOL';
  const dex = p.relationships?.dex?.data?.id || 'solana-dex';
  const parts = name.split('/').map((s) => s.trim());
  const baseMint = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
  const quoteMint = (p.relationships?.quote_token?.data?.id || '').replace(/^solana_/, '');
  const reserveUsd = Number(attr.reserve_in_usd || 0) || 0;
  const volume24hUsd = Number(attr.volume_usd?.h24 || 0) || 0;
  const anomaly = detectPoolAnomaly(name, reserveUsd, volume24hUsd);

  return {
    address: attr.address,
    name,
    dex,
    baseMint,
    quoteMint,
    baseSymbol: parts[0] || 'BASE',
    quoteSymbol: parts[1] || 'QUOTE',
    basePriceUsd: Number(attr.base_token_price_usd || 0) || 0,
    quotePriceUsd: Number(attr.quote_token_price_usd || 0) || 0,
    reserveUsd,
    volume24hUsd,
    volume1hUsd: Number(attr.volume_usd?.h1 || 0) || 0,
    priceChange24hPct: Number(attr.price_change_percentage?.h24 || 0) || 0,
    priceChange1hPct: Number(attr.price_change_percentage?.h1 || 0) || 0,
    buys24h: Number(attr.transactions?.h24?.buys || 0) || 0,
    sells24h: Number(attr.transactions?.h24?.sells || 0) || 0,
    poolCreatedAt: attr.pool_created_at ?? null,
    feeTierBps: inferFeeTierBps(name, dex),
    isAnomalyFlagged: anomaly.flagged,
    anomalyReason: anomaly.reason,
    category,
  };
}

export async function getPoolDetails(poolAddress: string) {
  return withTtlCache(`pool:${poolAddress}`, 60_000, async () => {
    const res = await cgFetch<{ data: RawPool }>(
      `/onchain/networks/solana/pools/${poolAddress}?include=base_token,quote_token,dex`
    );
    return mapRawPool(res.data);
  });
}

export async function getPoolOhlcv(
  poolAddress: string,
  timeframe: 'day' | 'hour' | 'minute' = 'hour',
  aggregate = 1,
  limit = 168
) {
  const key = `ohlcv:${poolAddress}:${timeframe}:${aggregate}:${limit}`;
  return withTtlCache(key, 60_000, async () => {
    const res = await cgFetch<{
      data?: { attributes?: { ohlcv_list?: number[][] } };
    }>(
      `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`
    );
    const list = res.data?.attributes?.ohlcv_list || [];
    const bars: OhlcvBar[] = list.map((row) => ({
      timestamp: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5] || 0),
    }));
    return sortAndCleanOhlcv(bars);
  });
}

export async function getSolanaPoolsDiscovery() {
  return withTtlCache('pools:discovery:v2', 60_000, async () => {
    const [trendingRes, newRes, microRes, bluechipMulti] = await Promise.all([
      cgFetch<{ data: RawPool[] }>(
        '/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1'
      ),
      cgFetch<{ data: RawPool[] }>('/onchain/networks/solana/new_pools?page=1'),
      cgFetch<{ data: RawPool[] }>(
        '/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=2500&reserve_in_usd_max=80000&h24_volume_usd_min=5000&sort=h24_volume_usd_desc&page=1'
      ).catch(() => ({ data: [] as RawPool[] })),
      cgFetch<{ data: RawPool[] }>(
        `/onchain/networks/solana/pools/multi/${PRESET_POOLS.map((p) => p.address).join(',')}`
      ).catch(() => ({ data: [] as RawPool[] })),
    ]);

    const bluechips = (bluechipMulti.data || []).map((p) => mapRawPool(p, 'bluechip'));
    const trending = (trendingRes.data || [])
      .map((p) => mapRawPool(p, 'trending'))
      .filter((p) => !p.isAnomalyFlagged);
    const newPools = (newRes.data || [])
      .map((p) => mapRawPool(p, 'new_longtail'))
      .filter((p) => !p.isAnomalyFlagged);
    const microLongTail = (microRes.data || [])
      .map((p) => mapRawPool(p, 'new_longtail'))
      .filter((p) => !p.isAnomalyFlagged);

    return { bluechips, trending, newPools, microLongTail };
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

export async function getTokenPools(mint: string) {
  return withTtlCache(`tokpools:${mint}`, 60_000, async () => {
    const res = await cgFetch<{ data: RawPool[] }>(
      `/onchain/networks/solana/tokens/${mint}/pools?sort=h24_volume_usd_liquidity_desc&page=1`
    );
    return (res.data || []).map((p) => mapRawPool(p));
  });
}

export async function getPoolTrades(poolAddress: string, minUsd = 100) {
  return withTtlCache(`trades:${poolAddress}:${minUsd}`, 45_000, async () => {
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
      `/onchain/networks/solana/pools/${poolAddress}/trades?trade_volume_in_usd_greater_than=${minUsd}`
    );

    const prints: TradePrint[] = (res.data || []).map((item) => {
      const a = item.attributes;
      const pFrom = Number(a.price_from_in_usd || 0);
      const pTo = Number(a.price_to_in_usd || 0);
      const priceUsd = a.kind === 'buy' ? pTo || pFrom : pFrom || pTo;
      return {
        txHash: a.tx_hash,
        timestamp: a.block_timestamp,
        trader: a.tx_from_address,
        kind: a.kind === 'buy' ? 'buy' : 'sell',
        volumeUsd: Number(a.volume_in_usd || 0) || 0,
        priceUsd,
        isAnomalous: Boolean(a.is_anomalous),
      };
    });
    return prints;
  });
}

export async function getBatchSolanaTokenPrices(mints: string[]) {
  const unique = Array.from(new Set(mints.filter(Boolean)));
  if (unique.length === 0) {
    return {} as Record<string, { priceUsd: number; marketCapUsd: number; volume24hUsd: number; change24hPct: number }>;
  }

  const out: Record<
    string,
    { priceUsd: number; marketCapUsd: number; volume24hUsd: number; change24hPct: number }
  > = {};

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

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
      })
    )
  );

  for (const r of results) {
    const prices = r.data.token_prices || {};
    const mcs = r.data.market_cap_usd || {};
    const vols = r.data.h24_volume_usd || {};
    const chgs = r.data.h24_price_change_percentage || {};
    for (const [mint, pStr] of Object.entries(prices)) {
      const priceUsd = Number(pStr || 0);
      if (priceUsd > 0) {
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
): Promise<
  Record<
    string,
    { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }
  >
> {
  const top = Array.from(new Set(mints)).slice(0, 15);
  if (top.length === 0) return {};
  const res = await withTtlCache(`tokmeta:v2:${top.join(',')}`, 90_000, async () => {
    const raw = await cgFetch<{
      data: Array<{
        attributes: {
          address: string;
          symbol: string;
          name: string;
          total_reserve_in_usd?: string | null;
        };
        relationships?: {
          top_pools?: { data?: Array<{ id?: string }> };
        };
      }>;
    }>(`/onchain/networks/solana/tokens/multi/${top.join(',')}`);
    const map: Record<
      string,
      { symbol: string; name: string; reserveUsd: number | null; topPoolAddress: string | null }
    > = {};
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
  });
  return res.data;
}

// Verified Solana RWA / xStock & Ondo mints + dynamic resolution fallback via /coins/{id}
const SOLANA_RWA_MINTS: Record<string, string> = {
  'nvidia-xstock': 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
  'circle-xstock': 'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1',
  'strategy-pp-variable-xstock': 'Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH',
  'microstrategy-xstock': 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ',
  'spacex-xstocks': 'Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8',
  'alphabet-xstock': 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
  'circle-internet-group-ondo-tokenized-stock': '6xHEyem9hmkGtVq6XGCiQUGpPsHBaoYuYdFNZa5ondo',
  'tesla-xstock': 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
  'strategy-stretch-preferred-ondo-tokenized': 'y6kSRF4i9tfMMjZziPHtQE1PeUS6bWEHTzZMFgXondo',
  'apple-xstock': 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
  'sp500-xstock': 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
};

export async function getTokenizedStocksBoard() {
  return withTtlCache('rwa:tokenized-stocks:v2', 90_000, async () => {
    const rows = await cgFetch<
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

    // Dynamically resolve any newly listed xStock/RWA coin not yet in SOLANA_RWA_MINTS
    const unknownCandidates = (rows || []).filter(
      (r) => !SOLANA_RWA_MINTS[r.id] && /xstock|ondo/i.test(r.id)
    );
    if (unknownCandidates.length > 0) {
      const resolved = await Promise.allSettled(
        unknownCandidates.slice(0, 4).map((c) =>
          cgFetch<{ id: string; platforms?: Record<string, string> }>(
            `/coins/${c.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`
          )
        )
      );
      for (const r of resolved) {
        if (r.status === 'fulfilled' && r.value.platforms?.solana) {
          SOLANA_RWA_MINTS[r.value.id] = r.value.platforms.solana;
        }
      }
    }

    // Cross-check Solana onchain price for all Solana RWA mints via CoinGecko simple/token_price
    const rwaMints = Array.from(
      new Set((rows || []).map((r) => SOLANA_RWA_MINTS[r.id]).filter(Boolean))
    );
    const onchainPrices = await getBatchSolanaTokenPrices(rwaMints).catch(
      () =>
        ({} as Record<
          string,
          { priceUsd: number; marketCapUsd: number; volume24hUsd: number; change24hPct: number }
        >)
    );

    return (rows || []).map((r): TokenizedStockRow => {
      const solMint = SOLANA_RWA_MINTS[r.id];
      const onchain = solMint ? onchainPrices[solMint] : undefined;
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
        premiumBps,
      };
    });
  });
}

export async function getTokenTopHolders(mint: string) {
  return withTtlCache(`topholders:${mint}`, 90_000, async (): Promise<WhaleHolderSummary> => {
    const res = await cgFetch<{
      data?: {
        attributes?: {
          holders?: Array<{
            rank?: number;
            address?: string;
            label?: string | null;
            percentage?: string | number;
            value?: string | number;
          }>;
        };
      };
    }>(`/onchain/networks/solana/tokens/${mint}/top_holders`);

    const raw = res.data?.attributes?.holders || [];
    const holders = raw.slice(0, 10).map((h, i) => ({
      rank: Number(h.rank ?? i + 1),
      address: String(h.address || ''),
      label: h.label ?? null,
      percentage: Number(h.percentage || 0) || 0,
      valueUsd: Number(h.value || 0) || 0,
    }));
    const top1Pct = holders[0]?.percentage ?? 0;
    const top10Pct = holders.reduce((acc, h) => acc + h.percentage, 0);
    return { top1Pct, top10Pct, holders };
  });
}

export async function getDerivativesTickers() {
  return withTtlCache('derivatives:tickers:v1', 60_000, async () => {
    const rows = await cgFetch<RawDerivativeTicker[]>('/derivatives');
    return Array.isArray(rows) ? rows : [];
  });
}

export async function pingCoinGecko(): Promise<{ ok: boolean; tier: string; status: number }> {
  const { key, tier, baseUrl, headerName } = getCgConfig();
  if (!key) return { ok: false, tier, status: 0 };
  const res = await fetch(`${baseUrl}/ping`, {
    signal: AbortSignal.timeout(6_000),
    headers: { [headerName]: key, Accept: 'application/json' },
    cache: 'no-store',
  });
  return { ok: res.ok, tier, status: res.status };
}

export async function getInactiveSolanaDirectory() {
  return withTtlCache('cg:inactive:solana:v1', 3_600_000, async () => {
    const raw = await cgFetch<
      Array<{
        id: string;
        symbol: string;
        name: string;
        platforms?: Record<string, string>;
      }>
    >('/coins/list?status=inactive&include_platform=true');

    const list = Array.isArray(raw) ? raw : [];
    const inactiveByMint: Record<string, { id: string; symbol: string; name: string }> = {};
    const sampleMints: Array<{ id: string; symbol: string; name: string; mint: string }> = [];

    for (const c of list) {
      const solMint = c.platforms?.solana?.trim();
      if (solMint) {
        const entry = {
          id: c.id,
          symbol: (c.symbol || c.id).toUpperCase(),
          name: c.name || c.symbol || c.id,
        };
        inactiveByMint[solMint] = entry;
        if (sampleMints.length < 25) {
          sampleMints.push({ ...entry, mint: solMint });
        }
      }
    }

    return {
      totalInactiveGlobal: list.length,
      totalInactiveSolana: Object.keys(inactiveByMint).length,
      inactiveByMint,
      sampleMints,
    };
  });
}

export async function getTokenOhlcv(
  mint: string,
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 90,
  includeInactiveSource = true
) {
  const key = `tokohlcv:${mint}:${timeframe}:${aggregate}:${limit}:${includeInactiveSource ? '1' : '0'}`;
  return withTtlCache(key, 90_000, async () => {
    const res = await cgFetch<{
      data?: { attributes?: { ohlcv_list?: number[][] } };
    }>(
      `/onchain/networks/solana/tokens/${mint}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&include_inactive_source=${includeInactiveSource ? 'true' : 'false'}`
    );
    const list = res.data?.attributes?.ohlcv_list || [];
    const bars: OhlcvBar[] = list.map((row) => ({
      timestamp: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5] || 0),
    }));
    return sortAndCleanOhlcv(bars);
  });
}

export async function getDeadSolanaCohort(
  timeframe: 'day' | 'hour' | 'minute' = 'day',
  aggregate = 1,
  limit = 90
) {
  return withTtlCache(`deadcohort:v1:${timeframe}:${aggregate}:${limit}`, 120_000, async () => {
    const dirRes = await getInactiveSolanaDirectory().catch(() => ({
      data: {
        totalInactiveGlobal: 0,
        totalInactiveSolana: 0,
        inactiveByMint: {} as Record<string, { id: string; symbol: string; name: string }>,
        sampleMints: [] as Array<{ id: string; symbol: string; name: string; mint: string }>,
      },
    }));

    const inactiveDir = dirRes.data;
    const seedMints = new Set(DEAD_COHORT_SEED_MINTS.map((s) => s.mint));
    const dynamicCandidates = inactiveDir.sampleMints
      .filter((s) => !seedMints.has(s.mint))
      .slice(0, 2)
      .map((s) => ({
        mint: s.mint,
        symbol: s.symbol,
        name: `${s.name} (CG Delisted)`,
        cohortStatus: 'DEAD_DELISTED' as const,
      }));

    const candidates = [...DEAD_COHORT_SEED_MINTS, ...dynamicCandidates];

    const settled = await Promise.allSettled(
      candidates.map(async (cand) => {
        let barsRes = await getTokenOhlcv(cand.mint, timeframe, aggregate, limit, true).catch(
          () => ({ data: [] as OhlcvBar[] })
        );
        // Delisted coins that ceased trading weeks ago may have empty 24h/7d candles — fallback to 90d final daily history so they are NEVER dropped!
        if (barsRes.data.length < 8 && timeframe !== 'day') {
          barsRes = await getTokenOhlcv(cand.mint, 'day', 1, 90, true).catch(() => ({
            data: [] as OhlcvBar[],
          }));
        }
        if (barsRes.data.length < 6) return null;

        const poolsRes = await cgFetch<{ data: RawPool[] }>(
          `/onchain/networks/solana/tokens/${cand.mint}/pools?include_inactive_source=true&page=1`
        ).catch(() => ({ data: [] as RawPool[] }));
        const rawTop = poolsRes.data?.[0];
        const mapped = rawTop ? mapRawPool(rawTop, 'delisted_dead') : null;
        const isListedInactive =
          Boolean(inactiveDir.inactiveByMint[cand.mint]) || cand.cohortStatus === 'DEAD_DELISTED';

        const pool: SolanaPoolSummary = mapped
          ? {
              ...mapped,
              name: mapped.name || `${cand.symbol} / SOL`,
              category: 'delisted_dead',
              cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
              isInactiveSource: true,
              feeTierBps: mapped.feeTierBps || 25,
            }
          : {
              address: cand.mint,
              name: `${cand.symbol} / SOL (Delisted)`,
              dex: 'solana-inactive',
              baseMint: cand.mint,
              quoteMint: 'So11111111111111111111111111111111111111112',
              baseSymbol: cand.symbol,
              quoteSymbol: 'SOL',
              basePriceUsd: barsRes.data[barsRes.data.length - 1]?.close ?? 0,
              quotePriceUsd: 1,
              reserveUsd: 1_500,
              volume24hUsd: 0,
              volume1hUsd: 0,
              priceChange24hPct: 0,
              priceChange1hPct: 0,
              buys24h: 0,
              sells24h: 0,
              poolCreatedAt: null,
              feeTierBps: 25,
              isAnomalyFlagged: false,
              category: 'delisted_dead',
              cohortStatus: isListedInactive ? 'DEAD_DELISTED' : 'DRAWDOWN_COLLAPSED',
              isInactiveSource: true,
            };

        return { pool, bars: barsRes.data };
      })
    );

    const entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }> = [];
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        entries.push(r.value);
      }
    }

    return {
      totalInactiveGlobal: inactiveDir.totalInactiveGlobal,
      totalInactiveSolana: inactiveDir.totalInactiveSolana,
      entries,
    };
  });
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
          .map((t) => {
            const realized = Number(t.realized_pnl_usd ?? 0) || 0;
            const unrealized =
              t.unrealized_pnl_usd !== null && t.unrealized_pnl_usd !== undefined
                ? Number(t.unrealized_pnl_usd) || 0
                : null;
            return {
              network: t.network || 'solana',
              address: t.address || '',
              symbol: (t.symbol || 'TOKEN').toUpperCase(),
              name: t.name || t.symbol || 'Solana Token',
              realizedPnlUsd: realized,
              unrealizedPnlUsd: unrealized,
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
            };
          })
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

export async function getFreshSolSpotUsd() {
  return withTtlCache('cg:fresh:sol:v1', 20_000, async () => {
    try {
      const simple = await cgFetch<{
        solana?: { usd?: number; last_updated_at?: number };
      }>('/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true');
      const px = Number(simple.solana?.usd || 0);
      const updatedMs = simple.solana?.last_updated_at
        ? simple.solana.last_updated_at * 1000
        : Date.now();
      if (px > 0) {
        return {
          priceUsd: px,
          source: 'coingecko:/simple/price?ids=solana',
          updatedAtMs: updatedMs,
        };
      }
    } catch {
      // Fallback cleanly to deep Orca SOL/USDC pool spot
    }
    const pool = await getPoolDetails('Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE');
    return {
      priceUsd: pool.data.basePriceUsd,
      source: 'coingecko:/pools/SOL-USDC',
      updatedAtMs: Date.now(),
    };
  });
}

export interface WalletBalanceEntry {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number;
  valueUsd: number;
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

        return {
          totalValueUsd: Number(a.total_value_usd || 0) || 0,
          balances,
        };
      } catch {
        return { totalValueUsd: 0, balances: [] };
      }
    }
  );
}
