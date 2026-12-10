'use client';

import React from 'react';
import Image from 'next/image';

export function BrandAttribution({ showDisclaimer = true }: { showDisclaimer?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer"
          aria-label="Powered by CoinGecko API"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-tq-border bg-tq-surface px-3 py-1.5 text-tq-ink transition hover:border-emerald-500/50 lg:min-h-0"
        >
          <Image
            src="/brand/coingecko-api-dark.svg"
            alt="Powered by CoinGecko API"
            width={132}
            height={24}
            unoptimized
            loading="eager"
            className="tq-brand-for-dark h-5 w-auto sm:h-6"
          />
          <Image
            src="/brand/coingecko-api-light.svg"
            alt="Powered by CoinGecko API"
            width={132}
            height={24}
            unoptimized
            loading="eager"
            className="tq-brand-for-light h-5 w-auto sm:h-6"
          />
        </a>

        <a
          href="https://www.geckoterminal.com"
          target="_blank"
          rel="noreferrer"
          aria-label="GeckoTerminal Solana DEX Data"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-tq-border bg-tq-surface px-3 py-1.5 text-tq-ink transition hover:border-cyan-500/50 lg:min-h-0"
        >
          <Image
            src="/brand/geckoterminal-dark.svg"
            alt="GeckoTerminal Solana DEX Data"
            width={136}
            height={26}
            unoptimized
            loading="eager"
            className="tq-brand-for-dark h-5 w-auto sm:h-6"
          />
          <Image
            src="/brand/geckoterminal-light.svg"
            alt="GeckoTerminal Solana DEX Data"
            width={136}
            height={26}
            unoptimized
            loading="eager"
            className="tq-brand-for-light h-5 w-auto sm:h-6"
          />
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
