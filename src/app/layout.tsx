import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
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
  title: 'TailQuant v7.0 | Institutional Solana DEX Quant & Risk Terminal',
  description:
    'Survivorship-Bias-Free Solana DEX Backtester (60/40 Walk-Forward + 3x3 Sensitivity), Continuous 1st-Passage + LVR LP Lab, Multi-Asset Jupiter Depth Matrix & Anti-Spoof Wallet Scanner.',
  openGraph: {
    title: 'TailQuant v7.0 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Are the numbers right, and is the risk visible? Unbiased Live+Dead Cohort Backtester, 60/40 Walk-Forward Validation, CLMM 1st-Passage + LVR, Multi-Asset Jupiter Matrix & Anti-Spoof Scanner.',
    type: 'website',
    siteName: 'TailQuant',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v7.0 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Unbiased Solana DEX Backtester, CLMM Breach Lab, Multi-Asset Jupiter Depth Matrix & Wallet Scanner powered by CoinGecko API.',
  },
};

const ANTI_FOUC_SCRIPT = `
try {
  var saved = localStorage.getItem('tq-theme');
  var prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  var theme = saved === 'light' || saved === 'dark' ? saved : (prefersLight ? 'light' : 'dark');
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.classList.toggle('dark', theme === 'dark');
} catch (e) {
  document.documentElement.setAttribute('data-theme', 'dark');
}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ANTI_FOUC_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-tq-bg text-tq-ink transition-colors duration-150 selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
