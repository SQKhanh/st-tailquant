import type { DerivativesDivergenceReport, DerivativesTickerRow } from './types';

export interface RawDerivativeTicker {
  market: string;
  symbol: string;
  index_id?: string;
  price?: string | number;
  index?: number;
  basis?: number;
  funding_rate?: number;
  open_interest?: number;
  volume_24h?: number;
  contract_type?: string;
}

export function analyzeDerivativesDivergence(
  rawTickers: RawDerivativeTicker[],
  baseSymbol: string,
  solanaDexSpotUsd: number,
  options?: { requestedSymbol?: string; isSolanaBenchmark?: boolean }
): DerivativesDivergenceReport {
  const rawSym = baseSymbol.toUpperCase().replace(/^\$/, '');
  // Map Solana xStock tickers (e.g. NVDAX -> NVDA) so tokenized stocks match global equity perps
  const symUpper =
    rawSym.length >= 5 && rawSym.endsWith('X') ? rawSym.slice(0, -1) : rawSym;
  const regex = new RegExp(`^(?:1000|XYZ:)?${symUpper}(?:USDT|USD|PERP|_|-|\\/)`, 'i');

  const matched = rawTickers
    .filter((t) => {
      if (t.contract_type !== 'perpetual') return false;
      const sym = (t.symbol || '').toUpperCase();
      return regex.test(sym) && Number(t.open_interest || 0) > 10_000;
    })
    .map((t): DerivativesTickerRow => {
      let markPriceUsd = Number(t.price || 0);
      let indexPriceUsd = Number(t.index || 0);
      // Adjust 1000BONK style perp quotes back to per-token scale if 1000x
      if (/^1000/i.test(t.symbol || '') && markPriceUsd > 0) {
        markPriceUsd /= 1000;
        indexPriceUsd /= 1000;
      }
      const fundingRatePct = Number(t.funding_rate || 0);
      const annualizedFundingPct = fundingRatePct * 3 * 365;
      const dexSpreadBps =
        solanaDexSpotUsd > 0 && markPriceUsd > 0
          ? ((markPriceUsd - solanaDexSpotUsd) / solanaDexSpotUsd) * 10_000
          : 0;

      return {
        market: t.market,
        symbol: t.symbol,
        markPriceUsd,
        indexPriceUsd,
        fundingRatePct,
        annualizedFundingPct,
        basisPct: Number(t.basis || 0),
        dexSpreadBps,
        openInterestUsd: Number(t.open_interest || 0),
        volume24hUsd: Number(t.volume_24h || 0),
      };
    })
    .sort((a, b) => b.openInterestUsd - a.openInterestUsd)
    .slice(0, 10);

  if (matched.length === 0) {
    return {
      baseSymbol: symUpper,
      requestedSymbol: options?.requestedSymbol ?? rawSym,
      isSolanaBenchmark: options?.isSolanaBenchmark ?? false,
      solanaDexSpotUsd,
      venueCount: 0,
      totalOpenInterestUsd: 0,
      totalVolume24hUsd: 0,
      oiWeightedFundingPct: 0,
      annualizedFundingPct: 0,
      avgDexBasisBps: 0,
      regime: 'BALANCED',
      tickers: [],
    };
  }

  const totalOpenInterestUsd = matched.reduce((a, b) => a + b.openInterestUsd, 0);
  const totalVolume24hUsd = matched.reduce((a, b) => a + b.volume24hUsd, 0);
  const oiDenom = Math.max(1, totalOpenInterestUsd);
  const oiWeightedFundingPct =
    matched.reduce((a, b) => a + b.fundingRatePct * b.openInterestUsd, 0) / oiDenom;
  const annualizedFundingPct = oiWeightedFundingPct * 3 * 365;
  const avgDexBasisBps =
    matched.reduce((a, b) => a + b.dexSpreadBps * b.openInterestUsd, 0) / oiDenom;

  let regime: DerivativesDivergenceReport['regime'] = 'BALANCED';
  if (annualizedFundingPct >= 25) regime = 'CROWDED_LONG';
  else if (annualizedFundingPct <= -10) regime = 'CROWDED_SHORT';
  else if (Math.abs(avgDexBasisBps) >= 35) regime = 'BASIS_DISLOCATION';

  return {
    baseSymbol: symUpper,
    requestedSymbol: options?.requestedSymbol ?? rawSym,
    isSolanaBenchmark: options?.isSolanaBenchmark ?? false,
    solanaDexSpotUsd,
    venueCount: matched.length,
    totalOpenInterestUsd,
    totalVolume24hUsd,
    oiWeightedFundingPct,
    annualizedFundingPct,
    avgDexBasisBps,
    regime,
    tickers: matched,
  };
}
