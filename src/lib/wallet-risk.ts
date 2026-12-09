import type { WalletHoldingRisk, WalletRiskReport } from './types';

const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
]);

const SOL_LST_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // SOL / WSOL
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', // mSOL
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', // JitoSOL
  'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', // bSOL
  'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v', // jupSOL
]);

const RWA_MINTS = new Set([
  'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', // NVDAx
  'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4kcpMHXjh37E', // TSLAx
  'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', // AAPLx
  'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', // SPYx
]);

export function classifyHoldingBucket(mint: string, symbol: string): WalletHoldingRisk['bucket'] {
  if (SOL_LST_MINTS.has(mint)) return 'SOL';
  if (STABLE_MINTS.has(mint)) return 'STABLE';
  if (RWA_MINTS.has(mint) || /xstock|bstock/i.test(symbol)) return 'RWA';
  return 'LONG_TAIL';
}

/**
 * Herfindahl-Hirschman Index (0..10,000 scale).
 * Single-asset 100% portfolio = 10,000; 4 equal weights = 2,500.
 */
export function computeHhi(valuesUsd: number[]): number {
  const positives = valuesUsd.filter((v) => Number.isFinite(v) && v > 0);
  const total = positives.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let hhi = 0;
  for (const v of positives) {
    const weightPct = (v / total) * 100;
    hhi += weightPct * weightPct;
  }
  return Math.min(10_000, hhi);
}

export function getConcentrationRegime(hhi: number): WalletRiskReport['concentrationRegime'] {
  if (hhi >= 5000) return 'CRITICAL';
  if (hhi >= 2500) return 'CONCENTRATED';
  if (hhi >= 1500) return 'MODERATE';
  return 'DIVERSIFIED';
}

export function buildWalletRiskReport(
  address: string,
  solBalance: number,
  rawHoldings: Array<{
    mint: string;
    symbol: string;
    name: string;
    uiAmount: number;
    priceUsd: number;
    poolReserveUsd: number | null;
    mintAuthorityActive: boolean | null;
    freezeAuthorityActive: boolean | null;
  }>
): WalletRiskReport {
  const enriched = rawHoldings
    .map((h) => ({
      ...h,
      valueUsd: Math.max(0, h.uiAmount * h.priceUsd),
    }))
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const priced = enriched.filter((h) => h.valueUsd > 0);
  const unpricedCount = enriched.length - priced.length;
  const totalValueUsd = priced.reduce((acc, h) => acc + h.valueUsd, 0);

  const hhiIndex = computeHhi(priced.map((h) => h.valueUsd));
  const concentrationRegime = getConcentrationRegime(hhiIndex);

  let solVal = 0;
  let stableVal = 0;
  let rwaVal = 0;
  let longTailVal = 0;
  let thinExitCount = 0;

  const holdings: WalletHoldingRisk[] = enriched.slice(0, 40).map((h) => {
    const weightPct = totalValueUsd > 0 ? (h.valueUsd / totalValueUsd) * 100 : 0;
    const bucket = classifyHoldingBucket(h.mint, h.symbol);
    if (h.valueUsd > 0) {
      if (bucket === 'SOL') solVal += h.valueUsd;
      else if (bucket === 'STABLE') stableVal += h.valueUsd;
      else if (bucket === 'RWA') rwaVal += h.valueUsd;
      else longTailVal += h.valueUsd;
    }

    const exitImpactPct =
      bucket !== 'STABLE' && h.poolReserveUsd && h.poolReserveUsd > 0 && h.valueUsd > 0
        ? (h.valueUsd / h.poolReserveUsd) * 100
        : null;

    let liquidityFlag: WalletHoldingRisk['liquidityFlag'] = 'UNPRICED';
    if (h.valueUsd > 0) {
      if (bucket === 'STABLE') {
        liquidityFlag = 'SETTLEMENT';
      } else if (bucket === 'SOL') {
        liquidityFlag = 'DEEP';
      } else if (exitImpactPct === null) {
        liquidityFlag = h.poolReserveUsd === 0 ? 'THIN_EXIT' : 'MODERATE';
      } else if (exitImpactPct >= 5) {
        liquidityFlag = 'THIN_EXIT';
        thinExitCount += 1;
      } else if (exitImpactPct >= 1) {
        liquidityFlag = 'MODERATE';
      } else {
        liquidityFlag = 'DEEP';
      }
    }

    return {
      mint: h.mint,
      symbol: h.symbol,
      name: h.name,
      uiAmount: h.uiAmount,
      priceUsd: h.priceUsd,
      valueUsd: h.valueUsd,
      weightPct,
      bucket,
      poolReserveUsd: h.poolReserveUsd,
      exitImpactPct,
      liquidityFlag,
      mintAuthorityActive: h.mintAuthorityActive,
      freezeAuthorityActive: h.freezeAuthorityActive,
    };
  });

  const denom = totalValueUsd > 0 ? totalValueUsd : 1;

  return {
    address,
    solBalance,
    totalValueUsd,
    pricedTokenCount: priced.length,
    unpricedTokenCount: unpricedCount,
    hhiIndex,
    concentrationRegime,
    buckets: {
      solPct: totalValueUsd > 0 ? (solVal / denom) * 100 : 0,
      stablePct: totalValueUsd > 0 ? (stableVal / denom) * 100 : 0,
      rwaPct: totalValueUsd > 0 ? (rwaVal / denom) * 100 : 0,
      longTailPct: totalValueUsd > 0 ? (longTailVal / denom) * 100 : 0,
    },
    thinExitCount,
    holdings,
  };
}
