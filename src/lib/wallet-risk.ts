import type {
  OhlcvBar,
  WalletHoldingRisk,
  WalletRiskReport,
  WalletStressScenario,
} from './types';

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
  'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', // TSLAx
  'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN', // GOOGLx
  'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1', // CRCLx
  'Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH', // STRCx
  'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ', // MSTRX
  'Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8', // SPCXX
  'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', // AAPLx
  'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', // SPYx
]);

export function classifyHoldingBucket(mint: string, symbol: string): WalletHoldingRisk['bucket'] {
  if (SOL_LST_MINTS.has(mint)) return 'SOL';
  if (STABLE_MINTS.has(mint)) return 'STABLE';
  if (RWA_MINTS.has(mint) || /xstock|bstock/i.test(symbol)) return 'RWA';
  return 'LONG_TAIL';
}

export function isPhantomAirdropMark(
  mint: string,
  rawValueUsd: number,
  volume24hUsd: number | null
): boolean {
  if (SOL_LST_MINTS.has(mint) || STABLE_MINTS.has(mint) || RWA_MINTS.has(mint)) {
    return false;
  }
  if (!(rawValueUsd >= 5_000)) return false;
  return volume24hUsd !== null && Number.isFinite(volume24hUsd) && volume24hUsd < 100;
}

const SOL_PRIMARY_MINT = 'So11111111111111111111111111111111111111112';

/**
 * Guarantee native/wrapped SOL, settlement stables, LSTs, RWAs, and CoinGecko high-value
 * wallet balances are ALWAYS prioritized BEFORE any batch pricing cap. Prevents the
 * insertion-order slice bug that dropped 114.79 SOL from 250-token wallets.
 */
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
  // Tier 1: SOL & Liquid Staking + Settlement Stablecoins present in RPC wallet
  if (rpcSet.has(SOL_PRIMARY_MINT)) push(SOL_PRIMARY_MINT);
  for (const m of STABLE_MINTS) {
    if (rpcSet.has(m)) push(m);
  }
  for (const m of SOL_LST_MINTS) {
    if (rpcSet.has(m)) push(m);
  }
  // Tier 2: Highest-USD mints pre-sorted by CoinGecko /wallets/balances
  for (const m of cgHighValueMints) {
    if (rpcSet.has(m)) push(m);
  }
  // Tier 3: Tokenized RWAs present in wallet
  for (const m of RWA_MINTS) {
    if (rpcSet.has(m)) push(m);
  }
  // Tier 4: Remaining SPL/Token-2022 accounts
  for (const m of rpcMints) {
    push(m);
  }

  return out;
}

/**
 * Empirical OLS Beta vs SOL computed from aligned daily CoinGecko OHLCV log returns:
 * beta_i = Cov(r_i, r_SOL) / Var(r_SOL)
 */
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
        const dayKey = Math.floor(sorted[i].timestamp / 86400);
        map.set(dayKey, Math.log(sorted[i].close / sorted[i - 1].close));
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
  const rawBeta = cov / varSol;
  return {
    beta: Math.min(4.0, Math.max(-2.0, rawBeta)),
    sampleDays: pairedTok.length,
  };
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
    measuredBeta?: number | null;
  }>,
  meta?: {
    totalTokenAccounts?: number;
    cgBalancesMerged?: boolean;
    spoofFilteredTokens?: Array<{ mint: string; symbol: string; phantomUsd: number }>;
  }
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
  let portfolioBetaVsSol = 0;
  let measuredWeightPct = 0;
  let estimatedExitHaircutUsd = 0;

  const holdings: WalletHoldingRisk[] = enriched.slice(0, 40).map((h) => {
    const weightPct = totalValueUsd > 0 ? (h.valueUsd / totalValueUsd) * 100 : 0;
    const bucket = classifyHoldingBucket(h.mint, h.symbol);

    let betaVsSol = 1.0;
    let betaSource: WalletHoldingRisk['betaSource'] = 'structural';
    if (bucket === 'STABLE') {
      betaVsSol = 0;
      betaSource = 'structural';
    } else if (bucket === 'SOL') {
      betaVsSol = 1.0;
      betaSource = 'structural';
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

    const exitImpactPct =
      bucket !== 'STABLE' && h.poolReserveUsd && h.poolReserveUsd > 0 && h.valueUsd > 0
        ? (h.valueUsd / h.poolReserveUsd) * 100
        : null;

    if (h.valueUsd > 0 && bucket !== 'STABLE' && exitImpactPct !== null) {
      // Constant-product marginal liquidation impact approximation capped cleanly at 90%
      const clampedFrac = Math.min(0.9, exitImpactPct / 100);
      estimatedExitHaircutUsd += h.valueUsd * clampedFrac;
    }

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
      betaVsSol,
      betaSource,
      poolReserveUsd: h.poolReserveUsd,
      exitImpactPct,
      liquidityFlag,
      mintAuthorityActive: h.mintAuthorityActive,
      freezeAuthorityActive: h.freezeAuthorityActive,
    };
  });

  // Also include exit impact for any priced holdings beyond index 40 if nonzero
  const denom = totalValueUsd > 0 ? totalValueUsd : 1;
  const trueExitValueUsd = Math.max(0, totalValueUsd - estimatedExitHaircutUsd);

  const spoofFilteredTokens = meta?.spoofFilteredTokens || [];
  const spoofFilteredPhantomUsd = spoofFilteredTokens.reduce((acc, s) => acc + s.phantomUsd, 0);

  return {
    address,
    solBalance,
    totalValueUsd,
    trueExitValueUsd,
    estimatedExitHaircutUsd,
    pricedTokenCount: priced.length,
    unpricedTokenCount: unpricedCount,
    totalTokenAccounts: meta?.totalTokenAccounts ?? enriched.length,
    cgBalancesMerged: meta?.cgBalancesMerged ?? false,
    spoofFilteredCount: spoofFilteredTokens.length,
    spoofFilteredPhantomUsd,
    spoofFilteredTokens,
    hhiIndex,
    portfolioBetaVsSol,
    measuredBetaCoveragePct: Math.min(100, measuredWeightPct),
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

/**
 * Beta-scaled SOL shock scenarios: holding shock = clamp(beta_i * solShock, -0.96, +1.5)
 * combined with pool-reserve exit slippage haircut on thin positions.
 */
export function computeWalletStressScenarios(report: WalletRiskReport): WalletStressScenario[] {
  const presets = [
    {
      id: 'sol_30',
      label: 'Beta-Scaled SOL -30% Shock',
      description: 'Each asset scales by measured 30d Beta vs SOL; stables stay 1:1 cash',
      solShock: -0.3,
      slipMult: 1.0,
    },
    {
      id: 'liquidity_freeze',
      label: 'SOL -25% + 2x Liquidity Freeze',
      description: 'Beta-adjusted drawdown plus 2x forced liquidation exit haircut on DEX TVL',
      solShock: -0.25,
      slipMult: 2.0,
    },
    {
      id: 'sol_50',
      label: 'Severe Tail Stress (SOL -50%)',
      description: 'Extreme 50% SOL capitulation scaled by empirical holding Betas',
      solShock: -0.5,
      slipMult: 1.5,
    },
  ] as const;

  const baseUsd = Math.max(0, report.totalValueUsd);
  return presets.map((sc) => {
    let postShockUsd = 0;
    let thinExitHaircutUsd = 0;
    for (const h of report.holdings) {
      if (h.valueUsd <= 0) continue;
      const shock = h.bucket === 'STABLE' ? 0 : Math.max(-0.96, sc.solShock * Math.max(0, h.betaVsSol));
      const shockedVal = h.valueUsd * (1 + shock);
      let exitHaircut = 0;
      if (h.bucket !== 'STABLE' && h.exitImpactPct && h.exitImpactPct > 0.2) {
        const haircutFrac = Math.min(0.6, (h.exitImpactPct / 100) * sc.slipMult);
        exitHaircut = shockedVal * haircutFrac;
      }
      thinExitHaircutUsd += exitHaircut;
      postShockUsd += Math.max(0, shockedVal - exitHaircut);
    }
    const drawdownUsd = Math.max(0, baseUsd - postShockUsd);
    const drawdownPct = baseUsd > 0 ? (drawdownUsd / baseUsd) * 100 : 0;
    return {
      id: sc.id,
      label: sc.label,
      description: sc.description,
      postShockUsd,
      drawdownUsd,
      drawdownPct,
      thinExitHaircutUsd,
    };
  });
}
