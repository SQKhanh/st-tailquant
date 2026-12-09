import { NextResponse } from 'next/server';
import { getRateLimiter } from '@/adapters/cache';
import { getClientIpKey, sanitizeErrorMessage, type RequestHeadersLike } from '@/domain/shared/security';

export interface TelemetryRecord {
  ts: string;
  route: string;
  status: number;
  durationMs: number;
  cacheHit: boolean;
  staleServed: boolean;
  upstreams: string[];
  error?: string;
}

export class ServiceHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ServiceHttpError';
    this.status = status;
  }
}

export class TelemetryContext {
  readonly route: string;
  private readonly upstreams = new Set<string>();
  cacheHit = false;
  staleServed = false;

  constructor(route: string) {
    this.route = route;
  }

  addUpstream(name: string): void {
    if (name) this.upstreams.add(name);
  }

  recordCacheState(meta?: { cached?: boolean; stale?: boolean }): void {
    if (meta?.cached) this.cacheHit = true;
    if (meta?.stale) this.staleServed = true;
  }

  toRecord(status: number, durationMs: number, error?: string): TelemetryRecord {
    const record: TelemetryRecord = {
      ts: new Date().toISOString(),
      route: this.route,
      status,
      durationMs: Math.max(0, Math.round(durationMs)),
      cacheHit: this.cacheHit,
      staleServed: this.staleServed,
      upstreams: Array.from(this.upstreams).sort(),
    };
    if (error) {
      record.error = sanitizeErrorMessage(error, 'Request failed');
    }
    return record;
  }
}

export function buildTelemetryRecord(
  ctx: TelemetryContext,
  status: number,
  durationMs: number,
  error?: string
): TelemetryRecord {
  return ctx.toRecord(status, durationMs, error);
}

export async function enforceRateLimit(
  req: RequestHeadersLike,
  routePrefix: string,
  maxRequests = 120,
  windowMs = 60_000
): Promise<NextResponse | null> {
  const clientKey = `${routePrefix}:${getClientIpKey(req)}`;
  const decision = await getRateLimiter().check(clientKey, maxRequests, windowMs);
  if (decision.allowed) return null;

  return NextResponse.json(
    {
      error: `Rate limit exceeded for ${routePrefix}. Retry in ${decision.retryAfterSeconds}s.`,
      retryAfterSeconds: decision.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(decision.retryAfterSeconds),
        'X-RateLimit-Remaining': '0',
      },
    }
  );
}

export async function withTelemetry<T>(
  route: string,
  handler: (telemetry: TelemetryContext) => Promise<{
    body: T;
    status?: number;
    headers?: Record<string, string>;
  }>
): Promise<NextResponse> {
  const startedAt = Date.now();
  const telemetry = new TelemetryContext(route);

  try {
    const result = await handler(telemetry);
    const status = result.status ?? 200;
    const rec = telemetry.toRecord(status, Date.now() - startedAt);
    emitTelemetryLog(rec);
    return NextResponse.json(result.body, {
      status,
      headers: result.headers,
    });
  } catch (err) {
    const status = err instanceof ServiceHttpError ? err.status : 502;
    const safeError = sanitizeErrorMessage(err, 'Upstream service error');
    const rec = telemetry.toRecord(status, Date.now() - startedAt, safeError);
    emitTelemetryLog(rec);
    return NextResponse.json({ error: safeError }, { status });
  }
}

function emitTelemetryLog(rec: TelemetryRecord): void {
  if (process.env.VITEST) return;
  console.info(JSON.stringify(rec));
}
