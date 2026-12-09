import type { SolanaPoolSummary } from '../shared/types';

export interface CrossDexDislocationRow {
  pair: string;
  buyDex: string;
  sellDex: string;
  buyPoolAddress: string;
  sellPoolAddress: string;
  buyPriceUsd: number;
  sellPriceUsd: number;
  minReserveUsd: number;
  grossSpreadBps: number;
  poolFeesBps: number;
  estimatedImpactBps: number;
  priorityFeeBps: number;
  totalFrictionBps: number;
  netExecutableSpreadBps: number;
  isNetExecutable: boolean;
}

function estimateClipImpactBps(clipUsd: number, reserveUsd: number): number {
  return Math.min(2500, 2 + (10_000 * clipUsd) / Math.max(reserveUsd, 5_000));
}

/**
 * Scans multiple DEX venues (Orca, Raydium, Meteora) for the same token pair and separates
 * headline price dislocation from net arbitrage after pool fees, depth impact, and priority tips.
 */
export function scanCrossDexDislocations(
  pools: SolanaPoolSummary[],
  clipUsd = 5_000,
  priorityTipBps = 2
): CrossDexDislocationRow[] {
  const byPair = new Map<string, SolanaPoolSummary[]>();
  for (const p of pools) {
    if (p.isAnomalyFlagged || !(p.basePriceUsd > 0) || p.reserveUsd < 5_000) continue;
    const pairKey = `${p.baseSymbol.toUpperCase()}/${p.quoteSymbol.toUpperCase()}`;
    const existing = byPair.get(pairKey) || [];
    existing.push(p);
    byPair.set(pairKey, existing);
  }

  const out: CrossDexDislocationRow[] = [];
  for (const [pair, group] of byPair.entries()) {
    if (group.length < 2) continue;

    // Distinct best low-ask vs high-bid venues across pool addresses
    const sorted = [...group].sort((a, b) => a.basePriceUsd - b.basePriceUsd);
    const buyVenue = sorted[0];
    const sellVenue = sorted[sorted.length - 1];
    if (buyVenue.address === sellVenue.address) continue;

    const grossSpreadBps =
      ((sellVenue.basePriceUsd - buyVenue.basePriceUsd) / buyVenue.basePriceUsd) * 10_000;
    const poolFeesBps = buyVenue.feeTierBps + sellVenue.feeTierBps;
    const estimatedImpactBps =
      estimateClipImpactBps(clipUsd, buyVenue.reserveUsd) +
      estimateClipImpactBps(clipUsd, sellVenue.reserveUsd);
    const totalFrictionBps = poolFeesBps + estimatedImpactBps + Math.max(0, priorityTipBps);
    const netExecutableSpreadBps = Math.max(0, grossSpreadBps - totalFrictionBps);

    out.push({
      pair,
      buyDex: buyVenue.dex,
      sellDex: sellVenue.dex,
      buyPoolAddress: buyVenue.address,
      sellPoolAddress: sellVenue.address,
      buyPriceUsd: buyVenue.basePriceUsd,
      sellPriceUsd: sellVenue.basePriceUsd,
      minReserveUsd: Math.min(buyVenue.reserveUsd, sellVenue.reserveUsd),
      grossSpreadBps,
      poolFeesBps,
      estimatedImpactBps,
      priorityFeeBps: Math.max(0, priorityTipBps),
      totalFrictionBps,
      netExecutableSpreadBps,
      isNetExecutable: netExecutableSpreadBps > 5,
    });
  }

  return out.sort((a, b) => b.netExecutableSpreadBps - a.netExecutableSpreadBps || b.grossSpreadBps - a.grossSpreadBps);
}
