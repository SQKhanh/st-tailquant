import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runCorrelationService } from '@/services/correlation.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'correlation', 60, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/correlation',
    async (telemetry) => {
      const body = await runCorrelationService({ days: searchParams.get('days') }, telemetry);
      return { body, headers: buildPublicCacheHeaders(30, 180) };
    },
    rateHeaders
  );
}
