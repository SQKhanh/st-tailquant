import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'TailQuant v6.0 — 60-Second Executive Risk Memo',
  description:
    'Four live CoinGecko Analyst + Solana Mainnet RPC + Jupiter v1 quantitative risk proofs with Markdown, CSV & PDF export.',
  openGraph: {
    title: 'TailQuant v6.0 — 60-Second Executive Risk Memo',
    description:
      'Live Survivorship-Bias Gap, Tight CLMM Breach Simulation, Jupiter TWAP Depth & Anti-Spoof Onchain Audit.',
    type: 'article',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TailQuant v6.0 — 60-Second Executive Risk Memo',
    description:
      'Four live institutional Solana DEX risk proofs powered by CoinGecko Analyst API & Jupiter Swap v1.',
  },
};

export default function BriefLayout({ children }: { children: React.ReactNode }) {
  return children;
}
