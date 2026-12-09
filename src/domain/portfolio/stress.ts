import type { WalletRiskReport, WalletStressScenario } from './types';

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
    return {
      id: sc.id,
      label: sc.label,
      description: sc.description,
      postShockUsd,
      drawdownUsd,
      drawdownPct: baseUsd > 0 ? (drawdownUsd / baseUsd) * 100 : 0,
      thinExitHaircutUsd,
    };
  });
}
