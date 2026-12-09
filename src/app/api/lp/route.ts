import { runLpService } from '@/services/lp.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'lp', 90, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  return withTelemetry('/api/lp', async (telemetry) => {
    const body = await runLpService(
      {
        mint: searchParams.get('mint'),
        pool: searchParams.get('pool'),
        capital: searchParams.get('capital'),
        horizon: searchParams.get('horizon'),
        lower: searchParams.get('lower'),
        upper: searchParams.get('upper'),
      },
      telemetry
    );
    return { body };
  });
}
