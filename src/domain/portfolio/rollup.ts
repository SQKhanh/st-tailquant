import { SOL_MINT } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import { buildWalletRiskReport, computePositionRealizableExitUsd } from './risk-engine';
import type { WalletRiskReport, WalletStressScenario } from './types';

export interface CustomStressShockInput {
  solShockPct: number; // -80 .. +50
  freezeMultiplier: number; // 1 .. 5
  stableDepegPct: number; // -15 .. 0
}

export interface CustomStressOutcome {
  solShockPct: number;
  freezeMultiplier: number;
  stableDepegPct: number;
  basePaperUsd: number;
  baseExitUsd: number;
  postShockUsd: number;
  thinExitHaircutUsd: number;
  pnlVsPaperUsd: number;
  pnlVsPaperPct: number;
  drawdownUsd: number;
  drawdownPct: number;
  drawdownVsExitUsd: number;
  drawdownVsExitPct: number;
}

export interface RollupWalletContribution {
  address: string;
  solBalance: number;
  totalValueUsd: number;
  trueExitValueUsd: number;
  estimatedExitHaircutUsd: number;
  hhiIndex: number;
  shareOfCombinedPct: number;
  isEmptyWallet: boolean;
  isExecutableAccount: boolean;
  rpcDegraded: boolean;
}

export interface MultiWalletRollupResult {
  addresses: string[];
  walletCount: number;
  consolidatedReport: WalletRiskReport;
  stressScenarios: WalletStressScenario[];
  walletBreakdown: RollupWalletContribution[];
  weightedAvgSingleHhi: number;
  hhiConsolidationDelta: number;
}

export function normalizeRollupAddresses(rawList: string[], maxCount = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawList) {
    const clean = raw.trim();
    if (!clean || !isValidBase58(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function clampCustomStressInput(input: CustomStressShockInput): CustomStressShockInput {
  const rawSol = Number.isFinite(input.solShockPct) ? input.solShockPct : 0;
  const rawFreeze = Number.isFinite(input.freezeMultiplier) ? input.freezeMultiplier : 1;
  const rawDepeg = Number.isFinite(input.stableDepegPct) ? input.stableDepegPct : 0;
  return {
    solShockPct: Math.max(-80, Math.min(50, rawSol)),
    freezeMultiplier: Math.max(1, Math.min(5, rawFreeze)),
    stableDepegPct: Math.max(-15, Math.min(0, rawDepeg)),
  };
}

/**
 * Computes interactive portfolio stress preserving strict monotonicity across
 * SOL shock (-80..+50%), liquidity freeze (1x..5x), and stablecoin depeg (0..-15%).
 * Baseline haircut fraction uses current position value vs pool reserve so crash paths
 * never paradoxically reduce liquidity slippage impact, matching risk-engine & stress.ts.
 */
export function computeCustomPortfolioStress(
  report: WalletRiskReport,
  input: CustomStressShockInput
): CustomStressOutcome {
  const safe = clampCustomStressInput(input);
  const basePaperUsd = Math.max(0, report.totalValueUsd);
  const baseExitUsd = Math.max(0, report.trueExitValueUsd);
  const positions =
    report.stressPositions && report.stressPositions.length > 0
      ? report.stressPositions
      : report.holdings;

  const solShockFrac = safe.solShockPct / 100;
  const stableDepegFrac = safe.stableDepegPct / 100;

  let rawPostShockUsd = 0;
  let thinExitHaircutUsd = 0;

  for (const h of positions) {
    if (h.valueUsd <= 0) continue;
    if (h.bucket === 'STABLE') {
      const shockedStable = Math.max(0, h.valueUsd * (1 + stableDepegFrac));
      rawPostShockUsd += shockedStable;
      continue;
    }

    const beta = Math.max(0, h.betaVsSol);
    const assetReturn = Math.max(-0.96, Math.min(1.0, solShockFrac * beta));
    const priceAdjustedUsd = Math.max(0, h.valueUsd * (1 + assetReturn));
    const baselineExit = computePositionRealizableExitUsd(
      h.valueUsd,
      h.poolReserveUsd,
      false,
      safe.freezeMultiplier
    );
    const stressedHaircutUsd = priceAdjustedUsd * baselineExit.haircutFrac;
    thinExitHaircutUsd += stressedHaircutUsd;
    rawPostShockUsd += Math.max(0, priceAdjustedUsd - stressedHaircutUsd);
  }

  const postShockUsd =
    safe.solShockPct <= 0
      ? Math.max(0, Math.min(baseExitUsd, rawPostShockUsd))
      : Math.max(0, rawPostShockUsd);

  const pnlVsPaperUsd = postShockUsd - basePaperUsd;
  const pnlVsPaperPct = basePaperUsd > 0 ? (pnlVsPaperUsd / basePaperUsd) * 100 : 0;
  const drawdownUsd = Math.max(0, basePaperUsd - postShockUsd);
  const drawdownVsExitUsd = Math.max(0, baseExitUsd - postShockUsd);

  return {
    solShockPct: safe.solShockPct,
    freezeMultiplier: safe.freezeMultiplier,
    stableDepegPct: safe.stableDepegPct,
    basePaperUsd,
    baseExitUsd,
    postShockUsd,
    thinExitHaircutUsd,
    pnlVsPaperUsd,
    pnlVsPaperPct,
    drawdownUsd,
    drawdownPct: basePaperUsd > 0 ? (drawdownUsd / basePaperUsd) * 100 : 0,
    drawdownVsExitUsd,
    drawdownVsExitPct: baseExitUsd > 0 ? (drawdownVsExitUsd / baseExitUsd) * 100 : 0,
  };
}

export function consolidateMultiWalletRisk(
  reports: WalletRiskReport[],
  buildStressFn: (report: WalletRiskReport) => WalletStressScenario[]
): MultiWalletRollupResult {
  if (reports.length === 0) {
    throw new Error('At least one wallet report is required for treasury rollup');
  }

  const uniqueReports: WalletRiskReport[] = [];
  const seenAddr = new Set<string>();
  for (const r of reports) {
    if (!r.address || seenAddr.has(r.address)) continue;
    seenAddr.add(r.address);
    uniqueReports.push(r);
  }

  const mergedByMint = new Map<
    string,
    {
      mint: string;
      symbol: string;
      name: string;
      uiAmount: number;
      priceUsd: number;
      poolReserveUsd: number | null;
      mintAuthorityActive: boolean | null;
      freezeAuthorityActive: boolean | null;
      measuredBeta: number | null;
    }
  >();

  let totalSolBalance = 0;
  let totalTokenAccounts = 0;
  let cgBalancesMerged = false;
  let anyRpcDegraded = false;
  const spoofMap = new Map<string, { mint: string; symbol: string; phantomUsd: number }>();

  for (const rep of uniqueReports) {
    totalSolBalance += rep.solBalance;
    totalTokenAccounts += rep.totalTokenAccounts ?? rep.holdings.length;
    if (rep.cgBalancesMerged) cgBalancesMerged = true;
    if (rep.rpcDegraded) anyRpcDegraded = true;
    for (const sp of rep.spoofFilteredTokens || []) {
      const prev = spoofMap.get(sp.mint);
      spoofMap.set(sp.mint, {
        mint: sp.mint,
        symbol: sp.symbol,
        phantomUsd: (prev?.phantomUsd ?? 0) + sp.phantomUsd,
      });
    }

    // Use 100% of valued tokens up to 150 accounts (stressPositions preserves #41+ beyond display slice(40))
    const pricedWithMint = (rep.stressPositions || []).filter(
      (p): p is typeof p & { mint: string } => typeof p.mint === 'string' && p.mint.length > 0 && p.valueUsd > 0
    );
    const useFullPositions = pricedWithMint.length > 0;
    const positionList = useFullPositions
      ? pricedWithMint.map((p) => {
          const px =
            typeof p.priceUsd === 'number' && p.priceUsd > 0
              ? p.priceUsd
              : p.uiAmount && p.uiAmount > 0
                ? p.valueUsd / p.uiAmount
                : 1;
          const amt =
            typeof p.uiAmount === 'number' && p.uiAmount > 0
              ? p.uiAmount
              : px > 0
                ? p.valueUsd / px
                : 0;
          return {
            mint: p.mint,
            symbol: p.symbol || p.mint.slice(0, 6),
            name: p.name || p.symbol || 'Solana SPL Token',
            uiAmount: amt,
            priceUsd: px,
            poolReserveUsd: p.poolReserveUsd,
            mintAuthorityActive: p.mintAuthorityActive ?? null,
            freezeAuthorityActive: p.freezeAuthorityActive ?? null,
            measuredBeta: p.betaSource === '30d_ohlcv' ? p.betaVsSol : null,
          };
        })
      : rep.holdings.map((h) => ({
          mint: h.mint,
          symbol: h.symbol,
          name: h.name,
          uiAmount: h.uiAmount,
          priceUsd: h.priceUsd,
          poolReserveUsd: h.poolReserveUsd,
          mintAuthorityActive: h.mintAuthorityActive,
          freezeAuthorityActive: h.freezeAuthorityActive,
          measuredBeta: h.betaSource === '30d_ohlcv' ? h.betaVsSol : null,
        }));

    for (const h of positionList) {
      const existing = mergedByMint.get(h.mint);
      if (!existing) {
        mergedByMint.set(h.mint, { ...h });
      } else {
        const prevVal = existing.uiAmount * existing.priceUsd;
        const addVal = h.uiAmount * h.priceUsd;
        const totalUi = existing.uiAmount + h.uiAmount;
        existing.uiAmount = totalUi;
        if (totalUi > 0 && prevVal + addVal > 0) {
          existing.priceUsd = (prevVal + addVal) / totalUi;
        } else if (h.priceUsd > 0 && existing.priceUsd <= 0) {
          existing.priceUsd = h.priceUsd;
        }
        if (existing.poolReserveUsd === null && h.poolReserveUsd !== null) {
          existing.poolReserveUsd = h.poolReserveUsd;
        } else if (existing.poolReserveUsd !== null && h.poolReserveUsd !== null) {
          existing.poolReserveUsd = Math.max(existing.poolReserveUsd, h.poolReserveUsd);
        }
        if (h.mintAuthorityActive === true) existing.mintAuthorityActive = true;
        if (h.freezeAuthorityActive === true) existing.freezeAuthorityActive = true;
        if (existing.measuredBeta === null && h.measuredBeta !== null) {
          existing.measuredBeta = h.measuredBeta;
        }
      }
    }
  }

  // Ensure SOL balance still reconciles cleanly if a wallet had empty SOL holding row
  if (totalSolBalance > 0 && !mergedByMint.has(SOL_MINT)) {
    mergedByMint.set(SOL_MINT, {
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana (Native + WSOL)',
      uiAmount: totalSolBalance,
      priceUsd: 0,
      poolReserveUsd: 15_000_000,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      measuredBeta: 1.0,
    });
  }

  const labelAddress = uniqueReports.map((r) => r.address).join('+');
  const consolidatedReport = buildWalletRiskReport(
    labelAddress,
    totalSolBalance,
    Array.from(mergedByMint.values()),
    {
      totalTokenAccounts,
      cgBalancesMerged,
      isExecutableAccount: uniqueReports.every((r) => Boolean(r.isExecutableAccount)),
      spoofFilteredTokens: Array.from(spoofMap.values()),
    }
  );
  consolidatedReport.rpcDegraded = anyRpcDegraded;

  const combinedNav = consolidatedReport.totalValueUsd;
  const walletBreakdown: RollupWalletContribution[] = uniqueReports.map((r) => ({
    address: r.address,
    solBalance: r.solBalance,
    totalValueUsd: r.totalValueUsd,
    trueExitValueUsd: r.trueExitValueUsd,
    estimatedExitHaircutUsd: r.estimatedExitHaircutUsd,
    hhiIndex: r.hhiIndex,
    shareOfCombinedPct: combinedNav > 0 ? (r.totalValueUsd / combinedNav) * 100 : 0,
    isEmptyWallet: Boolean(r.isEmptyWallet),
    isExecutableAccount: Boolean(r.isExecutableAccount),
    rpcDegraded: Boolean(r.rpcDegraded),
  }));

  const navSum = uniqueReports.reduce((acc, r) => acc + Math.max(0, r.totalValueUsd), 0);
  const weightedAvgSingleHhi =
    navSum > 0
      ? uniqueReports.reduce((acc, r) => acc + (r.totalValueUsd / navSum) * r.hhiIndex, 0)
      : uniqueReports[0]?.hhiIndex ?? 0;

  return {
    addresses: uniqueReports.map((r) => r.address),
    walletCount: uniqueReports.length,
    consolidatedReport,
    stressScenarios: buildStressFn(consolidatedReport),
    walletBreakdown,
    weightedAvgSingleHhi,
    hhiConsolidationDelta: consolidatedReport.hhiIndex - weightedAvgSingleHhi,
  };
}
