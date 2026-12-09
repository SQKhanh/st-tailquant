export interface RequestHeadersLike {
  headers: { get(name: string): string | null };
}

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidBase58(val: string | null | undefined): val is string {
  if (!val) return false;
  return BASE58_RE.test(val.trim());
}

export function classifyPoolSearchQuery(raw: string): {
  kind: 'empty' | 'base58_pool' | 'ticker_search' | 'malformed_address';
  cleaned: string;
  warning?: string;
} {
  const cleaned = raw.trim();
  if (cleaned.length < 2) return { kind: 'empty', cleaned };
  if (BASE58_RE.test(cleaned)) {
    return { kind: 'base58_pool', cleaned };
  }
  const hasInvalidChars = /[-_!@#$%^&*<>?;:'"\\|`~=+]/.test(cleaned.replace(/^\$/, ''));
  const looksLikeBrokenAddress =
    /^0x/i.test(cleaned) || (cleaned.length >= 20 && !/\s|\//.test(cleaned));
  if (hasInvalidChars || looksLikeBrokenAddress) {
    return {
      kind: 'malformed_address',
      cleaned,
      warning:
        'Invalid Solana pool address — paste a 32–44 char base58 pool address or search a clean ticker (e.g. BONK, NVDAx, WIF).',
    };
  }
  return { kind: 'ticker_search', cleaned };
}

export function clampNumber(
  raw: string | number | null | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Strip API keys, secret tokens, RPC URLs with embedded credentials, and filesystem paths
 * from thrown errors before serializing HTTP responses.
 */
export function sanitizeErrorMessage(err: unknown, fallback = 'Request failed'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const scrubbed = raw
    .replace(/CG-[A-Za-z0-9_-]{6,}/gi, '[REDACTED_KEY]')
    .replace(/x-cg-(?:pro|demo)-api-key[^\s,;)}\]]*/gi, '[REDACTED_HEADER]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^\s]+/gi, (url) => {
      try {
        const u = new URL(url);
        return u.origin;
      } catch {
        return '[UPSTREAM_URL]';
      }
    })
    .replace(/[A-Za-z]:\\[^\s]+/g, '[PATH]')
    .trim();
  return scrubbed.slice(0, 180) || fallback;
}

const rateBuckets = new Map<string, number[]>();

export function resetRateLimitStore() {
  rateBuckets.clear();
}

export function getClientIpKey(req: RequestHeadersLike): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'local';
}

export function checkRateLimit(
  clientKey: string,
  maxRequests = 120,
  windowMs = 60_000,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  if (rateBuckets.size > 2000) {
    rateBuckets.clear();
  }
  const cutoff = nowMs - windowMs;
  const existing = (rateBuckets.get(clientKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(clientKey, existing);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }
  existing.push(nowMs);
  rateBuckets.set(clientKey, existing);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - existing.length),
  };
}
