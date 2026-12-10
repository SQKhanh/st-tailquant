import { detectPoolAnomaly } from '@/domain/shared/anomaly';
import type { SolanaPoolSummary } from '@/domain/shared/types';

export interface RawPool {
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

export class CgUpstreamError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CgUpstreamError';
    this.status = status;
  }
}

export function getCgConfig() {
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

function combinedSignal(external: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const tSig = AbortSignal.timeout(timeoutMs);
  if (!external) return tSig;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, tSig]);
  return tSig;
}

export async function cgFetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  const { key, baseUrl, headerName } = getCgConfig();
  if (!key) {
    throw new Error('COINGECKO_API_KEY is not configured in server environment');
  }

  let lastErr: Error = new Error('CoinGecko upstream unreachable');
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) throw new Error('Request aborted by client');
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        signal: combinedSignal(signal, 12_000),
        headers: { [headerName]: key, Accept: 'application/json' },
        cache: 'no-store',
      });
      if (res.status === 404) {
        throw new CgUpstreamError(404, 'Solana pool or token resource not found upstream');
      }
      if ((res.status === 429 || res.status >= 500) && attempt === 0 && !signal?.aborted) {
        lastErr = new CgUpstreamError(res.status, `CoinGecko HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, 140 + Math.floor(Math.random() * 140)));
        continue;
      }
      if (!res.ok) {
        throw new CgUpstreamError(res.status, `CoinGecko HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof CgUpstreamError && err.status === 404) throw err;
      if (signal?.aborted) throw new Error('Request aborted by client');
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 120 + Math.floor(Math.random() * 120)));
      }
    }
  }
  throw lastErr;
}

export function inferFeeTierBps(name: string, dex: string): number {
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
  if (dex.includes('raydium') || dex.includes('pump')) return 25;
  return 25;
}

export function mapRawPool(p: RawPool, category?: SolanaPoolSummary['category']): SolanaPoolSummary {
  const attr = p.attributes || ({} as RawPool['attributes']);
  const name = attr.name || 'UNKNOWN / SOL';
  const dex = p.relationships?.dex?.data?.id || 'solana-dex';
  const parts = name.split('/').map((s) => s.trim());
  const reserveUsd = Number(attr.reserve_in_usd || 0) || 0;
  const volume24hUsd = Number(attr.volume_usd?.h24 || 0) || 0;
  const anomaly = detectPoolAnomaly(name, reserveUsd, volume24hUsd);

  return {
    address: attr.address,
    name,
    dex,
    baseMint: (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, ''),
    quoteMint: (p.relationships?.quote_token?.data?.id || '').replace(/^solana_/, ''),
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
