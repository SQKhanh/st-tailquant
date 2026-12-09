import { NextRequest, NextResponse } from 'next/server';
import { getSolanaPoolsDiscovery, searchSolanaPools } from '@/lib/coingecko';
import { PRESET_POOLS, PRESET_TOKENS, PRESET_WALLETS } from '@/lib/presets';

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get('q')?.trim() || '';
    if (q.length >= 2) {
      const search = await searchSolanaPools(q);
      return NextResponse.json({
        query: q,
        results: search.data,
        provenance: {
          endpoint: `/onchain/search/pools?query=${q}&network=solana`,
          cached: search.cached,
          ageSeconds: search.ageSeconds,
        },
      });
    }

    const discovery = await getSolanaPoolsDiscovery();
    return NextResponse.json({
      presets: {
        pools: PRESET_POOLS,
        tokens: PRESET_TOKENS,
        wallets: PRESET_WALLETS,
      },
      bluechips: discovery.data.bluechips,
      trending: discovery.data.trending.slice(0, 12),
      newPools: discovery.data.newPools.slice(0, 12),
      provenance: {
        endpoints: [
          '/onchain/networks/solana/trending_pools',
          '/onchain/networks/solana/new_pools',
          '/onchain/networks/solana/pools/multi/{pools}',
        ],
        cached: discovery.cached,
        stale: discovery.stale,
        ageSeconds: discovery.ageSeconds,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load pools' },
      { status: 500 }
    );
  }
}
