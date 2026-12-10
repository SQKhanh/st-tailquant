import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runExecutionService } from '@/services/execution.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'execution', 90, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/execution',
    async (telemetry) => {
      const body = await runExecutionService(
        {
          mint: searchParams.get('mint'),
          pool: searchParams.get('pool'),
          decimals: searchParams.get('decimals'),
          orderUsd: searchParams.get('orderUsd'),
          sizeUsd: searchParams.get('sizeUsd'),
          direction: searchParams.get('direction'),
        },
        telemetry,
        req.signal
      );
      return { body, headers: buildPublicCacheHeaders(30, 180) };
    },
    rateHeaders
  );
}
