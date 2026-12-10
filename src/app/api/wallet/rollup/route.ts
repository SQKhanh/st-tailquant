import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';
import { runWalletRollupService } from '@/services/wallet-rollup.service';

export const dynamic = 'force-dynamic';

async function executeRollup(req: Request, rawAddresses: string[]) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'wallet-rollup', 45, 60_000);
  if (blocked) return blocked;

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
  const { searchParams } = new URL(req.url);
  const csvParam = searchParams.get('addresses') || '';
  const repeated = searchParams.getAll('address');
  const rawList = [
    ...csvParam.split(',').map((s) => s.trim()),
    ...repeated.map((s) => s.trim()),
  ].filter(Boolean);

  return executeRollup(req, rawList);
}

export async function POST(req: Request) {
  let parsed: { addresses?: unknown } = {};
  try {
    parsed = (await req.json()) as { addresses?: unknown };
  } catch {
    parsed = {};
  }
  const rawList = Array.isArray(parsed.addresses)
    ? parsed.addresses.filter((x): x is string => typeof x === 'string')
    : [];

  return executeRollup(req, rawList);
}
