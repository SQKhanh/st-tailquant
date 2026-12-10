export const ANTI_FOUC_SCRIPT =
  "try{var s=localStorage.getItem('tq-theme');var t=s==='light'?'light':'dark';document.documentElement.setAttribute('data-theme',t);document.documentElement.classList.toggle('dark',t==='dark');}catch(e){document.documentElement.setAttribute('data-theme','dark');}";

export function buildStrictCspHeader(nonce: string, antiFoucSha256?: string): string {
  const scriptSrcParts = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (antiFoucSha256) {
    scriptSrcParts.push(`'sha256-${antiFoucSha256}'`);
  }
  return [
    "default-src 'self'",
    `script-src ${scriptSrcParts.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.coingecko.com https://coin-images.coingecko.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}
