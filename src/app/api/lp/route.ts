import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runLpService } from '@/services/lp.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'lp', 90, 60_000);
  if (blocked) return blocked;

  const { searchParams } = new URL(req.url);
  return withTelemetry(
    '/api/lp',
    async (telemetry) => {
      const body = await runLpService(
        {
          mint: searchParams.get('mint'),
          pool: searchParams.get('pool'),
          capital: searchParams.get('capital'),
          horizon: searchParams.get('horizon'),
          lower: searchParams.get('lower'),
          upper: searchParams.get('upper'),
        },
        telemetry,
        req.signal
      );
      return { body, headers: buildPublicCacheHeaders(30, 180) };
    },
    rateHeaders
  );
}
