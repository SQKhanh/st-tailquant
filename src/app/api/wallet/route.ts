import { runWalletAuditService } from '@/services/wallet-audit.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'wallet', 90, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  const address = searchParams.get('address') || '';
  return withTelemetry(
    '/api/wallet',
    async (telemetry) => {
      const body = await runWalletAuditService(address, telemetry, req.signal);
      return {
        body,
        headers: { 'Cache-Control': 'no-store' },
      };
    },
    rateHeaders
  );
}
