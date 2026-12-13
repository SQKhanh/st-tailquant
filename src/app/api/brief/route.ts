import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runExecutiveBriefService } from '@/services/brief.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'brief', 60, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/brief',
    async (telemetry) => {
      const body = await runExecutiveBriefService(
        {
          wallet: searchParams.get('wallet'),
          executionOrderUsd: searchParams.get('executionOrderUsd'),
          capitalUsd: searchParams.get('capitalUsd'),
        },
        telemetry
      );
      return {
        body,
        headers: body.stale || body.partialFailures.length > 0
          ? { 'Cache-Control': 'no-store' }
          : buildPublicCacheHeaders(30, 180),
      };
    },
    rateHeaders
  );
}
