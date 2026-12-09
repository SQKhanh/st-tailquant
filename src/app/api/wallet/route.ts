import { runWalletAuditService } from '@/services/wallet-audit.service';
import { enforceRateLimit, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, 'wallet', 90, 60_000);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const address = searchParams.get('address') || '';
  return withTelemetry('/api/wallet', async (telemetry) => {
    const body = await runWalletAuditService(address, telemetry);
    return { body };
  });
}
