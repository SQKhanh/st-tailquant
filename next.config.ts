import type { NextConfig } from 'next';

const COMMON_SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
