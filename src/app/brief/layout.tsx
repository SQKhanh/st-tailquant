import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'TailQuant v13.2 — 60-Second Executive Risk Memo',
  description:
    'Unified /api/brief BFF live snapshot across CoinGecko Analyst, Solana Mainnet RPC & Jupiter v1 with Markdown, CSV & PDF export.',
  openGraph: {
    title: 'TailQuant v13.2 — 60-Second Executive Risk Memo',
    description:
      'Live Survivorship-Bias Gap, 1st-Passage + Empirical LP Frontier, Jupiter TWAP Depth, Cash-and-Carry & Anti-Spoof Onchain Wallet Risk.',
    type: 'article',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v13.2 — 60-Second Executive Risk Memo',
    description:
      'Four live institutional Solana DEX risk proofs powered by CoinGecko Analyst API & Jupiter Swap v1.',
  },
};

export default function BriefLayout({ children }: { children: React.ReactNode }) {
  return children;
}
