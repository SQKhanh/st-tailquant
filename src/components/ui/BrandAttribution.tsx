'use client';

import React from 'react';

function CoinGeckoMark({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      width={compact ? 18 : 20}
      height={compact ? 18 : 20}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="10.5" fill="#8DC63F" />
      <path
        d="M15.8 8.3c-1.7-1.1-4.1-.9-5.8.6-1.4 1.2-2.2 3-1.9 4.9.3 2 1.9 3.6 3.9 3.9 2.2.3 4.3-.9 5.2-2.9.3-.7-.1-1.5-.8-1.8-.8-.3-1.6.1-2 .8-.4.7-1.2 1.1-2 1-.9-.1-1.6-.8-1.7-1.7-.1-.9.3-1.8 1.1-2.2.8-.4 1.8-.3 2.5.3.6.5 1.5.5 2-.1.5-.6.3-1.4-.5-2.8Z"
        fill="#0F172A"
      />
      <circle cx="14.5" cy="9.2" r="1.2" fill="#FFFFFF" />
    </svg>
  );
}

function GeckoTerminalMark({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      width={compact ? 18 : 20}
      height={compact ? 18 : 20}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#0F172A" stroke="#10B981" strokeWidth="1.5" />
      <path d="M6.5 15.5l4-4 2.8 2.8L17.5 9" stroke="#34D399" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17.5" cy="9" r="1.6" fill="#8DC63F" />
    </svg>
  );
}

export function BrandAttribution({ showDisclaimer = true }: { showDisclaimer?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-tq-border bg-tq-surface px-2.5 py-1.5 text-tq-ink hover:border-emerald-500/50 sm:min-h-0"
        >
          <CoinGeckoMark />
          <span className="text-xs font-bold tracking-tight">
            CoinGecko <span className="font-normal text-tq-muted">API</span>
          </span>
        </a>

        <a
          href="https://www.geckoterminal.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-tq-border bg-tq-surface px-2.5 py-1.5 text-tq-ink hover:border-cyan-500/50 sm:min-h-0"
        >
          <GeckoTerminalMark />
          <span className="text-xs font-bold tracking-tight">
            GeckoTerminal <span className="font-normal text-tq-muted">Solana DEX</span>
          </span>
        </a>
      </div>

      {showDisclaimer && (
        <span className="text-[11px] text-tq-muted">
          Data provided by CoinGecko API &amp; GeckoTerminal (analytical risk desk only, non-endorsed &amp; not financial advice).
        </span>
      )}
    </div>
  );
}
