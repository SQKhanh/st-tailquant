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
  title: 'TailQuant v6.1 | Institutional Solana DEX Quant & Risk Terminal',
  description:
    'Survivorship-Bias-Free Solana DEX Backtester (+ Custom Pool Injection), Concentrated LP Breach Lab, Multi-Asset Jupiter Execution Depth Matrix & Anti-Spoof Wallet Risk Scanner powered by CoinGecko API.',
  openGraph: {
    title: 'TailQuant v6.1 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Are the numbers right, and is the risk visible? Unbiased Live+Dead Cohort Backtester, CLMM Out-of-Range Simulator, Multi-Asset Jupiter Depth Matrix & Anti-Spoof Scanner.',
    type: 'website',
    siteName: 'TailQuant',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v6.1 | Institutional Solana DEX Quant & Risk Terminal',
    description:
      'Unbiased Solana DEX Backtester, CLMM Breach Lab, Multi-Asset Jupiter Depth Matrix & Wallet Scanner powered by CoinGecko API.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#090d16] text-slate-200 selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
