import { runExecutionService } from '@/services/execution.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'execution', 90, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  return withTelemetry('/api/execution', async (telemetry) => {
    const body = await runExecutionService(
      {
        mint: searchParams.get('mint'),
        pool: searchParams.get('pool'),
        decimals: searchParams.get('decimals'),
        orderUsd: searchParams.get('orderUsd'),
        sizeUsd: searchParams.get('sizeUsd'),
        direction: searchParams.get('direction'),
      },
      telemetry
    );
    return { body };
  });
}
