import { NextResponse } from 'next/server';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';
import { runWalletRollupService } from '@/services/wallet-rollup.service';

export const dynamic = 'force-dynamic';

async function executeRollup(
  req: Request,
  rawAddresses: string[],
  rateHeaders: Record<string, string>
) {
  return withTelemetry(
    '/api/wallet/rollup',
    async (telemetry) => {
      const body = await runWalletRollupService(rawAddresses, telemetry, req.signal);
      return {
        body,
        headers: { 'Cache-Control': 'no-store' },
      };
    },
    rateHeaders
  );
}

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'wallet-rollup', 45, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  const csvParam = searchParams.get('addresses') || '';
  const repeated = searchParams.getAll('address');
  const rawList = [
    ...csvParam.split(',').map((s) => s.trim()),
    ...repeated.map((s) => s.trim()),
  ].filter(Boolean);

  return executeRollup(req, rawList, rateHeaders);
}

export async function POST(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'wallet-rollup', 45, 60_000);
  if (blocked) return blocked;

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Expected JSON object with addresses array' },
      { status: 400, headers: { ...rateHeaders, 'Cache-Control': 'no-store' } }
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return NextResponse.json(
      { error: 'Expected JSON object with addresses array' },
      { status: 400, headers: { ...rateHeaders, 'Cache-Control': 'no-store' } }
    );
  }

  const candidate = (parsed as { addresses?: unknown }).addresses;
  if (!Array.isArray(candidate)) {
    return NextResponse.json(
      { error: 'Expected JSON object with addresses array' },
      { status: 400, headers: { ...rateHeaders, 'Cache-Control': 'no-store' } }
    );
  }

  const rawList = candidate.filter((x): x is string => typeof x === 'string');
  return executeRollup(req, rawList, rateHeaders);
}
