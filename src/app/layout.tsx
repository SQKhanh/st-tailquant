import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import Script from 'next/script';
import { ANTI_FOUC_SCRIPT } from '@/domain/shared/csp';
import './globals.css';

const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono', // deslop-ignore 34 -- Scoped exclusively to Solana pubkeys, hashes, and math formulas via .tq-code
});

export const metadata: Metadata = {
  metadataBase: new URL('https://st-tailquant.vercel.app'),
  title: 'TailQuant v13.2 — Institutional Solana DEX Quant & Risk Workstation',
  description:
    'Survivorship-Bias-Free Solana DEX Backtester, Interactive TradingView CLMM Impermanent-Loss Lab, Jupiter Execution Slippage Auditor, and Non-Custodial Wallet Risk Scanner powered by live CoinGecko Analyst API telemetry.',
  openGraph: {
    title: 'TailQuant v13.2 — Institutional Solana DEX Quant & Risk Workstation',
    description:
      'Audit survivorship illusion gaps, live interactive CLMM breach probabilities vs LVR, multi-asset execution depth, and onchain wallet concentration with zero mocked telemetry.',
    type: 'website',
    siteName: 'TailQuant',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v13.2 — Institutional Solana DEX Quant & Risk Workstation',
    description:
      'CoinGecko Analyst + Solana RPC + Jupiter v1 + Solana Actions/Blinks quant risk terminal.',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') || undefined;

  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable} dark`}
      data-theme="dark"
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-tq-bg text-tq-ink selection:bg-tq-accent-soft selection:text-tq-accent">
        <Script id="tq-anti-fouc" strategy="beforeInteractive" nonce={nonce}>
          {ANTI_FOUC_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
