import type {
  DerivativesDivergenceReport,
  DerivativesTickerRow,
  TradeFlowSummary,
  TradePrint,
} from './types';

export function analyzeTradeFlow(prints: TradePrint[]): TradeFlowSummary {
  if (prints.length === 0) {
    return {
      totalTrades: 0,
      buyCount: 0,
      sellCount: 0,
      buyVolumeUsd: 0,
      sellVolumeUsd: 0,
      totalVolumeUsd: 0,
      orderFlowImbalance: 0,
      buyVwapUsd: 0,
      sellVwapUsd: 0,
      vwapSpreadBps: 0,
      medianTradeUsd: 0,
      p95TradeUsd: 0,
      whaleSharePct: 0,
      anomalousCount: 0,
      recentPrints: [],
    };
  }

  let buyCount = 0;
  let sellCount = 0;
  let buyVolumeUsd = 0;
  let sellVolumeUsd = 0;
  let buyPriceWeightSum = 0;
  let sellPriceWeightSum = 0;
  let whaleVolumeUsd = 0;
  let anomalousCount = 0;
  const sizes: number[] = [];

  for (const t of prints) {
    const vol = Math.max(0, t.volumeUsd);
    sizes.push(vol);
    if (vol >= 5000) whaleVolumeUsd += vol;
    if (t.isAnomalous) anomalousCount += 1;
    if (t.kind === 'buy') {
      buyCount += 1;
      buyVolumeUsd += vol;
      if (t.priceUsd > 0) buyPriceWeightSum += t.priceUsd * vol;
    } else {
      sellCount += 1;
      sellVolumeUsd += vol;
      if (t.priceUsd > 0) sellPriceWeightSum += t.priceUsd * vol;
    }
  }

  const totalVolumeUsd = buyVolumeUsd + sellVolumeUsd;
  const orderFlowImbalance =
    totalVolumeUsd > 0 ? (buyVolumeUsd - sellVolumeUsd) / totalVolumeUsd : 0;
  const buyVwapUsd = buyVolumeUsd > 0 ? buyPriceWeightSum / buyVolumeUsd : 0;
  const sellVwapUsd = sellVolumeUsd > 0 ? sellPriceWeightSum / sellVolumeUsd : 0;
  const midVwap =
    buyVwapUsd > 0 && sellVwapUsd > 0 ? (buyVwapUsd + sellVwapUsd) / 2 : buyVwapUsd || sellVwapUsd;
  const vwapSpreadBps =
    midVwap > 0 && buyVwapUsd > 0 && sellVwapUsd > 0
      ? ((buyVwapUsd - sellVwapUsd) / midVwap) * 10_000
      : 0;

  sizes.sort((a, b) => a - b);
  return {
    totalTrades: prints.length,
    buyCount,
    sellCount,
    buyVolumeUsd,
    sellVolumeUsd,
    totalVolumeUsd,
    orderFlowImbalance,
    buyVwapUsd,
    sellVwapUsd,
    vwapSpreadBps,
    medianTradeUsd: sizes[Math.floor(sizes.length / 2)] ?? 0,
    p95TradeUsd: sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.95))] ?? 0,
    whaleSharePct: totalVolumeUsd > 0 ? (whaleVolumeUsd / totalVolumeUsd) * 100 : 0,
    anomalousCount,
    recentPrints: prints.slice(0, 40),
  };
}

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
  const isXStockToken = rawSym.length >= 5 && rawSym.endsWith('X');
  const symUpper = rawSym;
  const regex = isXStockToken
    ? new RegExp(`^${symUpper}(?:USDT|USD|PERP|_|-|\\/)`, 'i')
    : new RegExp(`^(?:100000|10000|1000|XYZ:)?${symUpper}(?:USDT|USD|PERP|_|-|\\/)`, 'i');

  const matched = rawTickers
    .filter((t) => {
      if (t.contract_type !== 'perpetual') return false;
      if (!regex.test((t.symbol || '').toUpperCase())) return false;
      if (!(Number(t.open_interest || 0) > 10_000)) return false;

      let px = Number(t.price || 0);
      const scaleMatch = /^(100000|10000|1000)(?=[A-Z])/i.exec(t.symbol || '');
      if (scaleMatch && px > 0) px /= Number(scaleMatch[1]);
      if (!(px > 0)) return false;
      // Sanity Guard: prevent cross-asset or unscaled contract basis explosion
      if (solanaDexSpotUsd > 0) {
        const ratio = px / solanaDexSpotUsd;
        if (ratio < 0.5 || ratio > 2.0) return false;
      }
      return true;
    })
    .map((t): DerivativesTickerRow => {
      let markPriceUsd = Number(t.price || 0);
      let indexPriceUsd = Number(t.index || 0);
      const scaleMatch = /^(100000|10000|1000)(?=[A-Z])/i.exec(t.symbol || '');
      if (scaleMatch && markPriceUsd > 0) {
        const div = Number(scaleMatch[1]);
        markPriceUsd /= div;
        indexPriceUsd /= div;
      }
      const fundingRatePct = Number(t.funding_rate || 0);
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
        annualizedFundingPct: fundingRatePct * 3 * 365,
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
