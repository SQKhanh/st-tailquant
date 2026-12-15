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
          omitBasket: searchParams.get('basket') === 'omit',
          wallet: searchParams.get('wallet'),
          executionOrderUsd: searchParams.get('executionOrderUsd'),
          capitalUsd: searchParams.get('capitalUsd'),
        },
        telemetry
      );
      return { body, headers: { 'Cache-Control': 'no-store' } };
    },
    rateHeaders
  );
}
