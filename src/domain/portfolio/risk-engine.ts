import { RWA_MINTS, SOL_LST_MINTS, STABLE_MINTS } from '../shared/anomaly';
import { SOL_MINT } from '../shared/presets';
import type { OhlcvBar } from '../shared/types';
import type { WalletHoldingRisk, WalletRiskReport } from './types';

export function classifyHoldingBucket(
  mint: string,
  symbol: string
): WalletHoldingRisk['bucket'] {
  if (SOL_LST_MINTS.has(mint)) return 'SOL';
  if (STABLE_MINTS.has(mint)) return 'STABLE';
  if (RWA_MINTS.has(mint) || /xstock|bstock/i.test(symbol)) return 'RWA';
  return 'LONG_TAIL';
}

export function prioritizeWalletMintsForPricing(
  rpcMints: string[],
  cgHighValueMints: string[] = [],
  limit = 150
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (m: string) => {
    if (!m || seen.has(m) || out.length >= limit) return;
    seen.add(m);
    out.push(m);
  };

  const rpcSet = new Set(rpcMints);
  if (rpcSet.has(SOL_MINT)) push(SOL_MINT);
  for (const m of STABLE_MINTS) if (rpcSet.has(m)) push(m);
  for (const m of SOL_LST_MINTS) if (rpcSet.has(m)) push(m);
  for (const m of cgHighValueMints) if (rpcSet.has(m)) push(m);
  for (const m of RWA_MINTS) if (rpcSet.has(m)) push(m);
  for (const m of rpcMints) push(m);
  return out;
}

export function computeEmpiricalBeta(
  tokenBars: OhlcvBar[],
  solBars: OhlcvBar[]
): { beta: number; sampleDays: number } | null {
  if (tokenBars.length < 7 || solBars.length < 7) return null;

  const toDayReturnMap = (bars: OhlcvBar[]) => {
    const sorted = [...bars].sort((a, b) => a.timestamp - b.timestamp);
    const map = new Map<number, number>();
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].close > 0 && sorted[i - 1].close > 0) {
        map.set(Math.floor(sorted[i].timestamp / 86400), Math.log(sorted[i].close / sorted[i - 1].close));
      }
    }
    return map;
  };

  const rTokMap = toDayReturnMap(tokenBars);
  const rSolMap = toDayReturnMap(solBars);
  const pairedTok: number[] = [];
  const pairedSol: number[] = [];
  for (const [day, rt] of rTokMap.entries()) {
    const rs = rSolMap.get(day);
    if (rs !== undefined && Number.isFinite(rt) && Number.isFinite(rs)) {
      pairedTok.push(rt);
      pairedSol.push(rs);
    }
  }
  if (pairedTok.length < 6) return null;

  const meanTok = pairedTok.reduce((a, b) => a + b, 0) / pairedTok.length;
  const meanSol = pairedSol.reduce((a, b) => a + b, 0) / pairedSol.length;
  let cov = 0;
  let varSol = 0;
  for (let i = 0; i < pairedTok.length; i++) {
    const dt = pairedTok[i] - meanTok;
    const ds = pairedSol[i] - meanSol;
    cov += dt * ds;
    varSol += ds * ds;
  }
  if (varSol <= 1e-10) return null;
  return {
    beta: Math.min(4.0, Math.max(-2.0, cov / varSol)),
    sampleDays: pairedTok.length,
  };
}

export function computeHhi(valuesUsd: number[]): number {
  const positives = valuesUsd.filter((v) => Number.isFinite(v) && v > 0);
  const total = positives.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let hhi = 0;
  for (const v of positives) {
    const w = (v / total) * 100;
    hhi += w * w;
  }
  return Math.min(10_000, hhi);
}

export function computePositionRealizableExitUsd(
  valueUsd: number,
  poolReserveUsd: number | null,
  isStable: boolean,
  liquidityFreeze = 1
): { exitUsd: number; haircutUsd: number; haircutFrac: number; baseImpactPct: number | null } {
  if (!(valueUsd > 0)) {
    return { exitUsd: 0, haircutUsd: 0, haircutFrac: 0, baseImpactPct: null };
  }
  const hasPool = poolReserveUsd !== null && Number.isFinite(poolReserveUsd) && poolReserveUsd > 0;
  const baseImpactPct = !isStable && hasPool ? (valueUsd / (poolReserveUsd as number)) * 100 : null;
  if (isStable || baseImpactPct === null) {
    return { exitUsd: valueUsd, haircutUsd: 0, haircutFrac: 0, baseImpactPct };
  }
  const freeze = Math.max(1, Number.isFinite(liquidityFreeze) ? liquidityFreeze : 1);
  const maxCap = freeze > 1 ? 0.95 : 0.9;
  const haircutFrac = Math.min(maxCap, (baseImpactPct / 100) * freeze);
  const haircutUsd = valueUsd * haircutFrac;
  return {
    exitUsd: Math.max(0, valueUsd - haircutUsd),
    haircutUsd,
    haircutFrac,
    baseImpactPct,
  };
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
    measuredBeta?: number | null;
  }>,
  meta?: {
    totalTokenAccounts?: number;
    cgBalancesMerged?: boolean;
    isExecutableAccount?: boolean;
    spoofFilteredTokens?: Array<{ mint: string; symbol: string; phantomUsd: number }>;
  }
): WalletRiskReport {
  const enriched = rawHoldings
    .map((h) => ({ ...h, valueUsd: Math.max(0, h.uiAmount * h.priceUsd) }))
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const priced = enriched.filter((h) => h.valueUsd > 0);
  const totalValueUsd = priced.reduce((acc, h) => acc + h.valueUsd, 0);
  const hhiIndex = computeHhi(priced.map((h) => h.valueUsd));

  let solVal = 0;
  let stableVal = 0;
  let rwaVal = 0;
  let longTailVal = 0;
  let thinExitCount = 0;
  let portfolioBetaVsSol = 0;
  let measuredWeightPct = 0;
  let estimatedExitHaircutUsd = 0;

  const evaluatedAll: WalletHoldingRisk[] = enriched.map((h, idx) => {
    const weightPct = totalValueUsd > 0 ? (h.valueUsd / totalValueUsd) * 100 : 0;
    const bucket = classifyHoldingBucket(h.mint, h.symbol);

    let betaVsSol = 1.0;
    let betaSource: WalletHoldingRisk['betaSource'] = 'structural';
    if (bucket === 'STABLE') {
      betaVsSol = 0;
    } else if (bucket === 'SOL') {
      betaVsSol = 1.0;
    } else if (typeof h.measuredBeta === 'number' && Number.isFinite(h.measuredBeta)) {
      betaVsSol = h.measuredBeta;
      betaSource = '30d_ohlcv';
    } else {
      betaVsSol = bucket === 'RWA' ? 0.35 : 1.45;
      betaSource = 'fallback';
    }

    if (h.valueUsd > 0) {
      portfolioBetaVsSol += (weightPct / 100) * betaVsSol;
      if (betaSource !== 'fallback') measuredWeightPct += weightPct;
      if (bucket === 'SOL') solVal += h.valueUsd;
      else if (bucket === 'STABLE') stableVal += h.valueUsd;
      else if (bucket === 'RWA') rwaVal += h.valueUsd;
      else longTailVal += h.valueUsd;
    }

    const effectiveReserveUsd =
      h.poolReserveUsd !== null
        ? h.poolReserveUsd
        : idx >= 40 && bucket === 'LONG_TAIL' && h.valueUsd > 0
          ? Math.max(500, h.valueUsd * 4)
          : null;

    const posExit = computePositionRealizableExitUsd(
      h.valueUsd,
      effectiveReserveUsd,
      bucket === 'STABLE',
      1
    );
    const exitImpactPct = posExit.baseImpactPct;
    estimatedExitHaircutUsd += posExit.haircutUsd;

    let liquidityFlag: WalletHoldingRisk['liquidityFlag'] = 'UNPRICED';
    if (h.valueUsd > 0) {
      if (bucket === 'STABLE') liquidityFlag = 'SETTLEMENT';
      else if (bucket === 'SOL') liquidityFlag = 'DEEP';
      else if (exitImpactPct === null) liquidityFlag = h.poolReserveUsd === 0 ? 'THIN_EXIT' : 'MODERATE';
      else if (exitImpactPct >= 5) {
        liquidityFlag = 'THIN_EXIT';
        thinExitCount += 1;
      } else if (exitImpactPct >= 1) liquidityFlag = 'MODERATE';
      else liquidityFlag = 'DEEP';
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
      betaVsSol,
      betaSource,
      poolReserveUsd: effectiveReserveUsd,
      exitImpactPct,
      liquidityFlag,
      mintAuthorityActive: h.mintAuthorityActive,
      freezeAuthorityActive: h.freezeAuthorityActive,
    };
  });

  const holdings = evaluatedAll.slice(0, 40);
  const residualSlice = evaluatedAll.slice(40).filter((h) => h.valueUsd > 0);
  const residualHaircutUsd = residualSlice.reduce(
    (acc, h) => acc + computePositionRealizableExitUsd(h.valueUsd, h.poolReserveUsd, h.bucket === 'STABLE', 1).haircutUsd,
    0
  );
  const stressPositions = evaluatedAll
    .filter((h) => h.valueUsd > 0)
    .map((h) => ({
      mint: h.mint,
      symbol: h.symbol,
      name: h.name,
      uiAmount: h.uiAmount,
      priceUsd: h.priceUsd,
      valueUsd: h.valueUsd,
      bucket: h.bucket,
      betaVsSol: h.betaVsSol,
      betaSource: h.betaSource,
      poolReserveUsd: h.poolReserveUsd,
      mintAuthorityActive: h.mintAuthorityActive,
      freezeAuthorityActive: h.freezeAuthorityActive,
    }));

  const denom = totalValueUsd > 0 ? totalValueUsd : 1;
  const spoofFilteredTokens = meta?.spoofFilteredTokens || [];
  const totalAccountsCount = meta?.totalTokenAccounts ?? enriched.length;

  return {
    address,
    solBalance,
    totalValueUsd,
    trueExitValueUsd: Math.max(0, totalValueUsd - estimatedExitHaircutUsd),
    estimatedExitHaircutUsd,
    pricedTokenCount: priced.length,
    unpricedTokenCount: enriched.length - priced.length,
    totalTokenAccounts: totalAccountsCount,
    cgBalancesMerged: meta?.cgBalancesMerged ?? false,
    isExecutableAccount: meta?.isExecutableAccount ?? false,
    isEmptyWallet: solBalance === 0 && totalAccountsCount === 0 && totalValueUsd === 0,
    spoofFilteredCount: spoofFilteredTokens.length,
    spoofFilteredPhantomUsd: spoofFilteredTokens.reduce((acc, s) => acc + s.phantomUsd, 0),
    spoofFilteredTokens,
    residualHoldingsSummary:
      residualSlice.length > 0
        ? {
            count: residualSlice.length,
            totalValueUsd: residualSlice.reduce((acc, h) => acc + h.valueUsd, 0),
            estimatedHaircutUsd: residualHaircutUsd,
          }
        : undefined,
    stressPositions,
    hhiIndex,
    portfolioBetaVsSol,
    measuredBetaCoveragePct: Math.min(100, measuredWeightPct),
    concentrationRegime: getConcentrationRegime(hhiIndex),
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
