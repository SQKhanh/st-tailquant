'use client';

interface ClientCacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const clientTabCache = new Map<string, ClientCacheEntry<unknown>>();
const MAX_CLIENT_CACHE = 30;

export function readClientTabCache<T>(key: string, maxAgeMs = 30_000): T | null {
  const entry = clientTabCache.get(key) as ClientCacheEntry<T> | undefined;
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  if (age < 0 || age >= maxAgeMs) {
    clientTabCache.delete(key);
    return null;
  }
  return entry.data;
}

export function clearClientTabCache(key: string) { clientTabCache.delete(key); }

export function writeClientTabCache<T>(key: string, data: T): void {
  if (clientTabCache.has(key)) clientTabCache.delete(key);
  clientTabCache.set(key, { data, fetchedAt: Date.now() });
  while (clientTabCache.size > MAX_CLIENT_CACHE) {
    const oldest = clientTabCache.keys().next().value;
    if (!oldest) break;
    clientTabCache.delete(oldest);
  }
}

export async function safeFetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();

  if (!contentType.includes('application/json')) {
    throw new Error(
      `Service returned non-JSON response (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}).`
    );
  }

  let parsed: (T & { error?: string }) | null = null;
  try {
    parsed = JSON.parse(rawText) as T & { error?: string };
  } catch {
    throw new Error(`Invalid JSON payload from endpoint (HTTP ${res.status}).`);
  }

  if (!res.ok || parsed?.error) {
    throw new Error(parsed?.error || `HTTP ${res.status}`);
  }
  return parsed;
}
