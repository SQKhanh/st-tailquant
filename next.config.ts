import type { NextConfig } from 'next';

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.coingecko.com https://coin-images.coingecko.com",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const COMMON_SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.coingecko.com' },
      { protocol: 'https', hostname: 'coin-images.coingecko.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/((?!actions\\.json|\\.well-known/actions\\.json|api/actions).*)',
        headers: [
          ...COMMON_SECURITY_HEADERS,
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: CSP_POLICY },
        ],
      },
      {
        source: '/(actions\\.json|\\.well-known/actions\\.json|api/actions/:path*)',
        headers: COMMON_SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
