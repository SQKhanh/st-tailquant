import { NextRequest, NextResponse } from 'next/server';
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

    const res = await scanSolanaWalletRisk(address);
    const stressScenarios = computeWalletStressScenarios(res.data);
    return NextResponse.json({
      report: res.data,
      stressScenarios,
      provenance: {
        sources: [
          'Solana Mainnet RPC (getBalance + getTokenAccountsByOwner + getAccountInfo)',
          'CoinGecko Analyst API (/onchain/simple/networks/solana/token_price + /tokens/multi)',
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
