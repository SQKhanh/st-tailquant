import { NextResponse } from 'next/server';
import { pingCoinGecko } from '@/lib/coingecko';
import { pingJupiter } from '@/lib/jupiter';
import { pingSolanaRpc } from '@/lib/solana';

export async function GET() {
  const [cg, rpc, jup] = await Promise.all([
    pingCoinGecko().catch(() => ({ ok: false, tier: 'pro', status: 0 })),
    pingSolanaRpc(),
    pingJupiter(),
  ]);

  return NextResponse.json({
    ok: cg.ok && rpc.ok,
    timestamp: new Date().toISOString(),
    services: {
      coingecko: { ok: cg.ok, tier: cg.tier, status: cg.status },
      solanaRpc: { ok: rpc.ok, slot: rpc.slot },
      jupiter: { ok: jup.ok, solOutUsdc: jup.solOutUsdc },
    },
    attribution: 'Powered by CoinGecko API (Analyst Plan) + Solana Mainnet RPC + Jupiter Quote v1',
  });
}
