import { ImageResponse } from 'next/og';

export const alt = 'TailQuant v11.0 — 60-Second Executive Risk Memo';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function BriefOpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #090d16 0%, #111827 55%, #082f49 100%)',
          color: '#e2e8f0',
          padding: '54px 60px',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.5)',
              color: '#34d399',
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '16px',
              fontWeight: 700,
            }}
          >
            TAILQUANT v11.0 · EXECUTIVE RISK MEMO
          </div>
          <div style={{ fontSize: '16px', color: '#67e8f9', fontWeight: 700 }}>
            MARKDOWN · CSV · PRINT PDF
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              fontSize: '48px',
              fontWeight: 800,
              lineHeight: 1.15,
              color: '#ffffff',
            }}
          >
            Four Live Institutional Solana Risk Proofs in 60 Seconds
          </div>
          <div style={{ fontSize: '21px', color: '#cbd5e1', lineHeight: 1.45 }}>
            1. Survivorship-Bias Gap · 2. Tight CLMM Breach vs Cushion · 3. Per-Step Jupiter TWAP
            &amp; RWA Premium · 4. Onchain Whale Reconciliation &amp; Empirical Beta
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid #1e293b',
            paddingTop: '18px',
            fontSize: '16px',
          }}
        >
          <span style={{ color: '#34d399', fontWeight: 700 }}>
            Data provided by CoinGecko API (Analyst Plan &amp; GeckoTerminal)
          </span>
          <span style={{ color: '#94a3b8' }}>st-tailquant.vercel.app/brief</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
