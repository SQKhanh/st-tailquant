import { NextRequest, NextResponse } from 'next/server';
import { getWalletAnalystPnl } from '@/lib/coingecko';
import { PRESET_WALLETS } from '@/lib/presets';
import {
  checkRateLimit,
  getClientIpKey,
  isValidBase58,
  sanitizeErrorMessage,
} from '@/lib/security';
import { scanSolanaWalletRisk } from '@/lib/solana';
import { computeWalletStressScenarios } from '@/lib/wallet-risk';

export async function GET(req: NextRequest) {
  try {
    const rl = checkRateLimit(`wallet:${getClientIpKey(req)}`, 90, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — please retry shortly' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const address = req.nextUrl.searchParams.get('address')?.trim() || PRESET_WALLETS[0].address;
    if (!isValidBase58(address)) {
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
          'CoinGecko Analyst API (/wallets/{address}/balances + /simple/price + /simple/token_price + /tokens/multi + /wallets/{address}/pnl)',
        ],
        cached: res.cached,
        stale: res.stale,
        ageSeconds: res.ageSeconds,
        fetchedAtMs: Date.now(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, 'Wallet risk scan error') },
      { status: 500 }
    );
  }
}
