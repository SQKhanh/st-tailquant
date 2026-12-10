import { buildPublicCacheHeaders } from '@/adapters/cache';
import { getSystemHealthReport } from '@/services/health.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'health', 120, 60_000);
  if (blocked) return blocked;

  return withTelemetry(
    '/api/health',
    async (telemetry) => {
      const body = await getSystemHealthReport(telemetry);
      return {
        body,
        status: body.ok ? 200 : 503,
        headers: body.ok ? buildPublicCacheHeaders(25, 60) : { 'Cache-Control': 'no-store' },
      };
    },
    rateHeaders
  );
}
