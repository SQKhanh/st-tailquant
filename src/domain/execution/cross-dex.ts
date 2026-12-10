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
 * Scans multiple DEX venues (Orca, Raydium, Meteora) for identical token mint pairs
 * (matching both baseMint AND quoteMint with real active liquidity and volume) and
 * deducts pool fees, size depth impact, and priority tips before flagging net arb.
 */
export function scanCrossDexDislocations(
  pools: SolanaPoolSummary[],
  clipUsd = 5_000,
  priorityTipBps = 2
): CrossDexDislocationRow[] {
  const byMintPair = new Map<string, SolanaPoolSummary[]>();
  for (const p of pools) {
    if (
      p.isAnomalyFlagged ||
      !(p.basePriceUsd > 0) ||
      !p.baseMint ||
      !p.quoteMint ||
      p.reserveUsd < 10_000 ||
      p.volume24hUsd < 5_000
    ) {
      continue;
    }
    const mintPairKey = `${p.baseMint}:${p.quoteMint}`;
    const existing = byMintPair.get(mintPairKey) || [];
    existing.push(p);
    byMintPair.set(mintPairKey, existing);
  }

  const out: CrossDexDislocationRow[] = [];
  for (const group of byMintPair.values()) {
    if (group.length < 2) continue;

    const sorted = [...group].sort((a, b) => a.basePriceUsd - b.basePriceUsd);
    const buyVenue = sorted[0];
    const sellVenue = sorted[sorted.length - 1];
    if (buyVenue.address === sellVenue.address || buyVenue.dex === sellVenue.dex) continue;

    const grossSpreadBps =
      ((sellVenue.basePriceUsd - buyVenue.basePriceUsd) / buyVenue.basePriceUsd) * 10_000;
    const poolFeesBps = buyVenue.feeTierBps + sellVenue.feeTierBps;
    const estimatedImpactBps =
      estimateClipImpactBps(clipUsd, buyVenue.reserveUsd) +
      estimateClipImpactBps(clipUsd, sellVenue.reserveUsd);
    const totalFrictionBps = poolFeesBps + estimatedImpactBps + Math.max(0, priorityTipBps);
    const netExecutableSpreadBps = Math.max(0, grossSpreadBps - totalFrictionBps);

    out.push({
      pair: `${buyVenue.baseSymbol.toUpperCase()}/${buyVenue.quoteSymbol.toUpperCase()}`,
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

  return out.sort(
    (a, b) => b.netExecutableSpreadBps - a.netExecutableSpreadBps || b.grossSpreadBps - a.grossSpreadBps
  );
}
