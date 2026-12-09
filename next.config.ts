import type { NextConfig } from 'next';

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
        // Standard application routes & terminal pages deny clickjacking framing
        source: '/((?!actions\\.json|api/actions).*)',
        headers: [
          ...COMMON_SECURITY_HEADERS,
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        // Solana Actions / Blinks endpoints keep CORS open while preserving sniffing protections
        source: '/(actions\\.json|api/actions/:path*)',
        headers: COMMON_SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
