import { computePositionRealizableExitUsd } from './risk-engine';
import type { WalletRiskReport, WalletStressScenario } from './types';

export interface StressPresetSpec {
  id: string;
  label: string;
  description: string;
  solShock: number;
  freezeFactor: number;
}

export function computeSingleStressScenario(
  report: WalletRiskReport,
  sc: StressPresetSpec
): WalletStressScenario {
  const basePaperUsd = Math.max(0, report.totalValueUsd);
  const baseExitUsd = Math.max(0, report.trueExitValueUsd);
  const positions =
    report.stressPositions && report.stressPositions.length > 0
      ? report.stressPositions
      : report.holdings;

  let rawPostShockUsd = 0;
  let thinExitHaircutUsd = 0;

  for (const h of positions) {
    if (h.valueUsd <= 0) continue;
    const rawShock =
      h.bucket === 'STABLE'
        ? 0
        : Math.min(0, Math.max(-0.96, sc.solShock * Math.max(0, h.betaVsSol)));
    const priceAdjustedUsd = h.valueUsd * (1 + rawShock);
    // Apply stressed liquidity depth contraction against baseline impact ratio so depth
    // never paradoxically improves simply because mark price dropped during a crash.
    const baselineExit = computePositionRealizableExitUsd(
      h.valueUsd,
      h.poolReserveUsd,
      h.bucket === 'STABLE',
      sc.freezeFactor
    );
    const stressedHaircutUsd = priceAdjustedUsd * baselineExit.haircutFrac;
    thinExitHaircutUsd += stressedHaircutUsd;
    rawPostShockUsd += Math.max(0, priceAdjustedUsd - stressedHaircutUsd);
  }

  // Enforce strict monotonicity: 0 <= Post-Stress Realizable <= Current True Exit Value <= Paper NAV
  const postShockUsd = Math.max(0, Math.min(baseExitUsd, rawPostShockUsd));
  const drawdownUsd = Math.max(0, basePaperUsd - postShockUsd);
  const drawdownVsExitUsd = Math.max(0, baseExitUsd - postShockUsd);

  return {
    id: sc.id,
    label: sc.label,
    description: sc.description,
    postShockUsd,
    drawdownUsd,
    drawdownPct: basePaperUsd > 0 ? (drawdownUsd / basePaperUsd) * 100 : 0,
    drawdownVsExitUsd,
    drawdownVsExitPct: baseExitUsd > 0 ? (drawdownVsExitUsd / baseExitUsd) * 100 : 0,
    thinExitHaircutUsd,
  };
}

export function computeWalletStressScenarios(report: WalletRiskReport): WalletStressScenario[] {
  const presets: readonly StressPresetSpec[] = [
    {
      id: 'sol_30',
      label: 'Beta-Scaled SOL -30% Shock',
      description: 'Each asset drops by empirical 30d Beta vs SOL on current exit depth; stables stay 1:1 cash',
      solShock: -0.3,
      freezeFactor: 1.0,
    },
    {
      id: 'liquidity_freeze',
      label: 'SOL -30% + 2x Liquidity Freeze',
      description: 'Same -30% SOL drawdown combined with 2x DEX pool depth contraction (haircut up to 95%)',
      solShock: -0.3,
      freezeFactor: 2.0,
    },
    {
      id: 'sol_50',
      label: 'Severe Tail Stress (SOL -50% + 2x Freeze)',
      description: 'Extreme 50% SOL capitulation paired with 2x depth freeze across all valued holdings',
      solShock: -0.5,
      freezeFactor: 2.0,
    },
  ];

  return presets.map((sc) => computeSingleStressScenario(report, sc));
}
