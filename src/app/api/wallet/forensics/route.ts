import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';
import { runWalletForensicsService } from '@/services/wallet-forensics.service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'wallet_forensics', 60, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  const address = searchParams.get('address') || '';
  return withTelemetry(
    '/api/wallet/forensics',
    async (telemetry) => {
      const body = await runWalletForensicsService(address, telemetry, req.signal);
      return {
        body,
        headers: { 'Cache-Control': 'no-store' },
      };
    },
    rateHeaders
  );
}
