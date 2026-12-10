import { ImageResponse } from 'next/og';

export const alt = 'TailQuant v13.1 — Institutional Solana DEX Quant & Risk Workstation';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #090d16 0%, #0f172a 60%, #06281e 100%)',
          color: '#e2e8f0',
          padding: '54px 60px',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        }}
      >
        {/* Top bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                border: '2px solid #10b981',
                background: 'rgba(16, 185, 129, 0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#34d399',
                fontSize: '24px',
                fontWeight: 800,
              }}
            >
              TQ
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '28px', fontWeight: 800, color: '#ffffff' }}>
                  TailQuant
                </span>
                <span
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    color: '#34d399',
                    border: '1px solid rgba(16,185,129,0.5)',
                    background: 'rgba(16,185,129,0.12)',
                    padding: '4px 10px',
                    borderRadius: '6px',
                  }}
                >
                  v13.1 INSTITUTIONAL
                </span>
              </div>
              <span style={{ fontSize: '15px', color: '#94a3b8' }}>
                Solana Long-Tail Financial Markets &amp; Quantitative Risk Desk
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              border: '1px solid rgba(34, 211, 238, 0.45)',
              background: 'rgba(34, 211, 238, 0.1)',
              color: '#67e8f9',
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '15px',
              fontWeight: 700,
            }}
          >
            LIVE TELEMETRY · 0 MOCK DATA
          </div>
        </div>

        {/* Hero Statement */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              fontSize: '46px',
              fontWeight: 800,
              lineHeight: 1.15,
              color: '#ffffff',
              letterSpacing: '-0.02em',
            }}
          >
            Survivorship-Free Backtests, CLMM Breach Risk &amp; Live Jupiter Depth Matrix
          </div>
          <div style={{ fontSize: '21px', color: '#cbd5e1', lineHeight: 1.4 }}>
            &ldquo;Are the numbers right, and is the risk visible?&rdquo; — Auditing dead Solana
            cohorts, concentrated LP toxic conversions, Almgren-Chriss TWAP splits &amp; wallet
            anti-spoof quarantine.
          </div>
        </div>

        {/* 4 Moat Pillars */}
        <div style={{ display: 'flex', gap: '16px' }}>
          {[
            { title: 'Dead + Custom Cohort', sub: 'Paste Any Pool + 3,800+ Delisted', c: '#fbbf24' },
            { title: 'CLMM Risk Lab', sub: 'Out-of-Range Breach & 0d Fee Halt', c: '#38bdf8' },
            { title: 'Depth Matrix', sub: 'SOL · WIF · BONK · JUP · NVDAx', c: '#34d399' },
            { title: 'Anti-Spoof Audit', sub: 'Whale SOL + $0-Vol Quarantine', c: '#f472b6' },
          ].map((card) => (
            <div
              key={card.title}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                background: 'rgba(17, 24, 39, 0.92)',
                border: '1px solid #1e293b',
                borderRadius: '12px',
                padding: '16px 18px',
              }}
            >
              <span style={{ fontSize: '18px', fontWeight: 700, color: card.c }}>
                {card.title}
              </span>
              <span style={{ fontSize: '13px', color: '#94a3b8' }}>{card.sub}</span>
            </div>
          ))}
        </div>

        {/* Footer */}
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
            Data provided by CoinGecko API · GeckoTerminal · Solana RPC · Jupiter v1
          </span>
          <span style={{ color: '#94a3b8' }}>st-tailquant.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
