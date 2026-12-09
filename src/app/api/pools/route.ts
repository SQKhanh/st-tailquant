import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runPoolsService } from '@/services/pools.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'pools', 120, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q') || '';

  return withTelemetry('/api/pools', async (telemetry) => {
    const body = await runPoolsService(query, telemetry);
    return {
      body,
      headers: body.mode === 'discovery' ? buildPublicCacheHeaders(30, 120) : undefined,
    };
  });
}
