import { NextResponse } from 'next/server';
import { ACTION_CORS_HEADERS } from '@/app/actions.json/route';
import {
  buildBlinkGetPayload,
  buildBlinkPostPayload,
  resolvePublicActionOrigin,
} from '@/services/blink.service';
import { checkRateLimitWithHeaders, withTelemetry } from '@/services/telemetry';

export const dynamic = 'force-dynamic';

function attachCors(res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(ACTION_CORS_HEADERS)) {
    res.headers.set(k, v);
  }
  return res;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_CORS_HEADERS });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ mint: string }> }
) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'blink-get', 90, 60_000);
  if (blocked) return attachCors(blocked);

  const { mint } = await context.params;
  const origin = resolvePublicActionOrigin(req, req.url);
  const res = await withTelemetry(
    '/api/actions/quote/[mint]#GET',
    async (telemetry) => {
      const body = await buildBlinkGetPayload(mint, origin, telemetry);
      return { body, headers: { ...ACTION_CORS_HEADERS, 'Cache-Control': 'no-store' } };
    },
    rateHeaders
  );
  return attachCors(res);
}

export async function POST(
  req: Request,
  context: { params: Promise<{ mint: string }> }
) {
  const { blocked, rateHeaders } = await checkRateLimitWithHeaders(req, 'blink-post', 60, 60_000);
  if (blocked) return attachCors(blocked);

  const { mint } = await context.params;
  const { searchParams } = new URL(req.url);
  const parsedBody = (await req.json().catch(() => ({}))) as { account?: unknown };

  const res = await withTelemetry(
    '/api/actions/quote/[mint]#POST',
    async (telemetry) => {
      const body = await buildBlinkPostPayload(
        mint,
        searchParams.get('amountUsd'),
        parsedBody?.account,
        telemetry
      );
      return { body, headers: { ...ACTION_CORS_HEADERS, 'Cache-Control': 'no-store' } };
    },
    rateHeaders
  );
  return attachCors(res);
}
