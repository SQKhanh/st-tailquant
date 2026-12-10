import { NextResponse, type NextRequest } from 'next/server';
import { ANTI_FOUC_SCRIPT, buildStrictCspHeader } from '@/domain/shared/csp';

let cachedAntiFoucSha256: string | null = null;

async function getAntiFoucSha256(): Promise<string> {
  if (cachedAntiFoucSha256) return cachedAntiFoucSha256;
  const bytes = new TextEncoder().encode(ANTI_FOUC_SCRIPT);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest));
  let binary = '';
  for (const b of arr) binary += String.fromCharCode(b);
  cachedAntiFoucSha256 = btoa(binary);
  return cachedAntiFoucSha256;
}

export async function middleware(request: NextRequest) {
  const randomBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(randomBytes);
  let raw = '';
  for (const b of randomBytes) raw += String.fromCharCode(b);
  const nonce = btoa(raw);

  const scriptSha256 = await getAntiFoucSha256();
  const cspHeader = buildStrictCspHeader(nonce, scriptSha256);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set('Content-Security-Policy', cspHeader);
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|brand/|opengraph-image|brief/opengraph-image|actions\\.json|\\.well-known/actions\\.json|api/actions).*)',
  ],
};
