import type { Metadata } from 'next';

const title = 'TailQuant v13.2 — Solana Risk Brief: Returns After Costs';
const description =
  'Compare modeled returns across Solana pool samples after fees and slippage. Check missing CoinGecko histories, LP risk and Jupiter quote coverage.';

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'article' },
  twitter: { card: 'summary_large_image', title, description },
};

export default function BriefLayout({ children }: { children: React.ReactNode }) {
  return children;
}
