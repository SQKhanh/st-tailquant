import { getSystemHealthReport } from '@/services/health.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'health', 120, 60_000);
  if (limited) return limited;

  return withTelemetry('/api/health', async (telemetry) => {
    const body = await getSystemHealthReport(telemetry);
    return { body, status: body.ok ? 200 : 503 };
  });
}
