import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runPoolsService } from '@/services/pools.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'pools', 120, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q') || '';

  return withTelemetry(
    '/api/pools',
    async (telemetry) => {
      const body = await runPoolsService(query, telemetry);
      return {
        body,
        headers: body.mode === 'discovery' ? buildPublicCacheHeaders(30, 120) : undefined,
      };
    },
    rateHeaders
  );
}
