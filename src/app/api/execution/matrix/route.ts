import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runExecutionMatrixService } from '@/services/matrix.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'execution-matrix', 60, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/execution/matrix',
    async (telemetry) => {
      const body = await runExecutionMatrixService(
        {
          sizeUsd: searchParams.get('sizeUsd'),
          orderUsd: searchParams.get('orderUsd'),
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
