import { runBacktestService } from '@/services/backtest.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'backtest', 90, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  return withTelemetry('/api/backtest', async (telemetry) => {
    const body = await runBacktestService(
      {
        mode: searchParams.get('mode'),
        pool: searchParams.get('pool'),
        strategy: searchParams.get('strategy'),
        timeframe: searchParams.get('timeframe'),
        aggregate: searchParams.get('aggregate'),
        limit: searchParams.get('limit'),
        capital: searchParams.get('capital'),
        positionPct: searchParams.get('positionPct'),
        feeBps: searchParams.get('feeBps'),
        stopLossPct: searchParams.get('stopLossPct'),
        slippageMult: searchParams.get('slippageMult'),
        executionTiming: searchParams.get('executionTiming'),
        customPools: searchParams.get('customPools'),
      },
      telemetry
    );
    return { body };
  });
}
