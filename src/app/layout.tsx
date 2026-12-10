import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import { ANTI_FOUC_SCRIPT } from '@/domain/shared/csp';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://st-tailquant.vercel.app'),
  title: 'TailQuant v12.1 | Institutional Solana DEX Quant & Risk Terminal',
  description:
    'Survivorship-Bias-Free Solana DEX Backtester (DSR, MinBTL, Cornish-Fisher mVaR/ES), Yang-Zhang + Empirical LP Frontier, Cash-and-Carry Scanner, Multi-Wallet Rollup & Monotonic Stress.',
  openGraph: {
    title: 'TailQuant v12.1 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Are the numbers right, and is the risk visible? DSR, Cornish-Fisher mVaR, Empirical LP Frontier, Cross-Venue Cash-and-Carry Carry, Multi-Wallet DAO Rollup & Interactive Stress.',
    type: 'website',
    siteName: 'TailQuant',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v12.1 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Unbiased Solana DEX Backtester, CLMM Breach Lab, Multi-Asset Jupiter Depth Matrix & Wallet Scanner powered by CoinGecko API.',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const nonce = hdrs.get('x-nonce') || undefined;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: ANTI_FOUC_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-tq-bg text-tq-ink selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
