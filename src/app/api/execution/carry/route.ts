import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runCashAndCarryService } from '@/services/carry.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'execution-carry', 60, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/execution/carry',
    async (telemetry) => {
      const body = await runCashAndCarryService(
        {
          sizeUsd: searchParams.get('sizeUsd') || searchParams.get('orderUsd'),
          perpTakerBps: searchParams.get('perpTakerBps'),
        },
        telemetry,
        req.signal
      );
      return { body, headers: buildPublicCacheHeaders(30, 180) };
    },
    rateHeaders
  );
}
