import { NextRequest, NextResponse } from 'next/server';
import { getWalletAnalystPnl } from '@/lib/coingecko';
import { PRESET_WALLETS } from '@/lib/presets';
import { isValidSolanaAddress, scanSolanaWalletRisk } from '@/lib/solana';
import { computeWalletStressScenarios } from '@/lib/wallet-risk';

export async function GET(req: NextRequest) {
  try {
    const address = req.nextUrl.searchParams.get('address')?.trim() || PRESET_WALLETS[0].address;
    if (!isValidSolanaAddress(address)) {
      return NextResponse.json(
        { error: 'Invalid Solana wallet address (expected 32-44 base58 characters)' },
        { status: 400 }
      );
    }

    const [res, pnlRes] = await Promise.all([
      scanSolanaWalletRisk(address),
      getWalletAnalystPnl(address).catch(() => ({ data: null, cached: false })),
    ]);
    const stressScenarios = computeWalletStressScenarios(res.data);
    return NextResponse.json({
      report: res.data,
      historicalPnl: pnlRes.data,
      stressScenarios,
      provenance: {
        sources: [
          'Solana Mainnet RPC (getBalance + getTokenAccountsByOwner + getMultipleAccounts)',
          'CoinGecko Analyst API (/onchain/simple/networks/solana/token_price + /tokens/multi + /wallets/{address}/pnl)',
        ],
        cached: res.cached,
        stale: res.stale,
        ageSeconds: res.ageSeconds,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Wallet risk scan error' },
      { status: 500 }
    );
  }
}
