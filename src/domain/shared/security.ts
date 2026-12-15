export interface RequestHeadersLike {
  headers: { get(name: string): string | null };
}

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, bigint>(
  Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, BigInt(idx)])
);

/**
 * Decodes and validates strict 32-byte Ed25519 Solana public keys (Base58),
 * rejecting non-32-byte strings such as "22222222222222222222222222222222".
 */
export function isValidBase58(val: string | null | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (!BASE58_RE.test(trimmed)) return false;

  let leadingZeros = 0;
  while (leadingZeros < trimmed.length && trimmed[leadingZeros] === '1') {
    leadingZeros += 1;
  }
  if (leadingZeros === trimmed.length) {
    return leadingZeros === 32;
  }

  let acc = BigInt(0);
  for (let i = leadingZeros; i < trimmed.length; i++) {
    const digit = BASE58_MAP.get(trimmed[i]);
    if (digit === undefined) return false;
    acc = acc * BigInt(58) + digit;
  }

  let valueBytes = 0;
  let tmp = acc;
  while (tmp > BigInt(0)) {
    valueBytes += 1;
    tmp >>= BigInt(8);
  }
  return leadingZeros + valueBytes === 32;
}

export function classifyPoolSearchQuery(raw: string): {
  kind: 'empty' | 'base58_pool' | 'ticker_search' | 'malformed_address';
  cleaned: string;
  warning?: string;
} {
  const cleaned = raw.trim();
  if (cleaned.length < 2) return { kind: 'empty', cleaned };
  const candidate: string | null = cleaned;
  if (isValidBase58(candidate)) {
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
        'Invalid Solana pool address — paste a 32-byte base58 pool address or search a clean ticker (e.g. BONK, NVDAx, WIF).',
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

export function clampInt(
  raw: string | number | null | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  return Math.round(clampNumber(raw, min, max, fallback));
}

/**
 * Strip API keys, secret tokens, RPC URLs with embedded credentials, upstream API paths,
 * and filesystem paths from thrown errors before serializing HTTP responses.
 */
export function sanitizeErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (
    err instanceof TypeError ||
    err instanceof SyntaxError ||
    err instanceof ReferenceError ||
    err instanceof RangeError
  ) {
    return fallback;
  }
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  if (/\b(?:TypeError|SyntaxError|ReferenceError|RangeError)\b|Cannot read propert/i.test(raw)) {
    return fallback;
  }
  const scrubbed = raw
    .replace(/CG-[A-Za-z0-9_-]{6,}/gi, '[REDACTED_KEY]')
    .replace(/x-cg-(?:pro|demo)-api-key[^\s,;)}\]]*/gi, '[REDACTED_HEADER]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^\s,;)}\]]+/gi, '[UPSTREAM_API]')
    .replace(/\/onchain\/[^\s,;)}\]]+/gi, '[UPSTREAM_PATH]')
    .replace(/\/api\/v[0-9]+\/[^\s,;)}\]]+/gi, '[UPSTREAM_PATH]')
    .replace(/[A-Za-z]:\\[^\s]+/g, '[PATH]')
    .trim();
  return scrubbed.slice(0, 180) || fallback;
}

const MAX_RATE_BUCKETS = 2000;
const rateBuckets = new Map<string, number[]>();

export function resetRateLimitStore() {
  rateBuckets.clear();
}

export function getClientIpKey(req: RequestHeadersLike): string {
  const vercelFwd = req.headers.get('x-vercel-forwarded-for');
  if (vercelFwd) {
    const first = vercelFwd.split(',')[0]?.trim();
    if (first) return first;
  }
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'local';
}

function pruneAndEvictRateBuckets(cutoff: number) {
  for (const [k, timestamps] of rateBuckets.entries()) {
    const latest = timestamps[timestamps.length - 1] ?? 0;
    if (latest <= cutoff) rateBuckets.delete(k);
  }
  while (rateBuckets.size >= MAX_RATE_BUCKETS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (!oldestKey) break;
    rateBuckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  clientKey: string,
  maxRequests = 120,
  windowMs = 60_000,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSeconds: number; remaining: number; resetEpochSeconds: number } {
  const cutoff = nowMs - windowMs;
  const existing = (rateBuckets.get(clientKey) || []).filter((ts) => ts > cutoff);

  if (existing.length === 0 && !rateBuckets.has(clientKey) && rateBuckets.size >= MAX_RATE_BUCKETS) {
    pruneAndEvictRateBuckets(cutoff);
  }

  rateBuckets.delete(clientKey);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(clientKey, existing);
    return {
      allowed: false,
      retryAfterSeconds,
      remaining: 0,
      resetEpochSeconds: Math.ceil((oldest + windowMs) / 1000),
    };
  }

  existing.push(nowMs);
  rateBuckets.set(clientKey, existing);
  const oldestActive = existing[0] ?? nowMs;
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - existing.length),
    resetEpochSeconds: Math.ceil((oldestActive + windowMs) / 1000),
  };
}
