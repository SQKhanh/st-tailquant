import { buildPublicCacheHeaders } from '@/adapters/cache';
import { runExecutiveBriefService } from '@/services/brief.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'brief', 60, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  return withTelemetry('/api/brief', async (telemetry) => {
    const body = await runExecutiveBriefService(
      {
        wallet: searchParams.get('wallet'),
        executionOrderUsd: searchParams.get('executionOrderUsd'),
        capitalUsd: searchParams.get('capitalUsd'),
      },
      telemetry
    );
    return { body, headers: buildPublicCacheHeaders(30, 120) };
  });
}
