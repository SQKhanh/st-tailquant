import { clmmImpermanentLoss, cpmmImpermanentLoss, normalCdf } from './math';

export function computeOutOfRangeBreachProb(
  annualizedVol: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): {
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  terminalOutOfRangeProbPct: number;
  firstPassageTouchProbPct: number;
  outOfRangeProbPct: number;
} {
  const tau = Math.max(1 / 365, horizonDays / 365);
  const sigmaT = Math.max(0.005, annualizedVol * Math.sqrt(tau));
  const nu = -0.5 * sigmaT * sigmaT;
  const pa = Math.max(0.01, lowerRatio);
  const pb = Math.max(pa + 0.0005, upperRatio);

  const b = Math.log(pa);
  const u = Math.log(pb);
  const termLow = Math.min(1, Math.max(0, normalCdf((b - nu) / sigmaT)));
  const termHigh = Math.min(1, Math.max(0, 1 - normalCdf((u - nu) / sigmaT)));
  const terminalProb = Math.min(1, termLow + termHigh);

  // If spot P_0 = 1 is already outside [pa, pb] (single-sided range), touch prob is immediately 100%
  if (pa >= 1 || pb <= 1) {
    return {
      lowerBreachProbPct: termLow * 100,
      upperBreachProbPct: termHigh * 100,
      terminalOutOfRangeProbPct: terminalProb * 100,
      firstPassageTouchProbPct: 100,
      outOfRangeProbPct: terminalProb * 100,
    };
  }

  const mirrorExpLow = Math.exp(Math.min(50, (2 * nu * b) / (sigmaT * sigmaT)));
  const touchLow = Math.min(
    1,
    Math.max(termLow, normalCdf((b - nu) / sigmaT) + mirrorExpLow * normalCdf((b + nu) / sigmaT))
  );

  const mirrorExpHigh = Math.exp(Math.max(-50, (2 * nu * u) / (sigmaT * sigmaT)));
  const touchHigh = Math.min(
    1,
    Math.max(
      termHigh,
      normalCdf((-u + nu) / sigmaT) + mirrorExpHigh * normalCdf((-u - nu) / sigmaT)
    )
  );

  const touchCombined = Math.min(
    1,
    Math.max(terminalProb, 1 - (1 - touchLow) * (1 - touchHigh))
  );

  return {
    lowerBreachProbPct: termLow * 100,
    upperBreachProbPct: termHigh * 100,
    terminalOutOfRangeProbPct: terminalProb * 100,
    firstPassageTouchProbPct: touchCombined * 100,
    outOfRangeProbPct: terminalProb * 100,
  };
}

export function expectedHorizonImpermanentLoss(
  annualizedVol: number,
  horizonDays: number,
  lowerRatio: number,
  upperRatio: number
): {
  expectedCpmmIlPct: number;
  expectedClmmIlPct: number;
  timeInRangeProbPct: number;
  lowerBreachProbPct: number;
  upperBreachProbPct: number;
  terminalOutOfRangeProbPct: number;
  firstPassageTouchProbPct: number;
  outOfRangeProbPct: number;
} {
  const tau = Math.max(1 / 365, horizonDays / 365);
  const sigmaT = Math.max(0.005, annualizedVol * Math.sqrt(tau));
  const drift = -0.5 * sigmaT * sigmaT;

  const steps = 180;
  const zMin = -4.5;
  const zMax = 4.5;
  const dz = (zMax - zMin) / steps;

  let expCpmm = 0;
  let expClmm = 0;
  let normSum = 0;
  let inRangeWeight = 0;

  for (let i = 0; i < steps; i++) {
    const z = zMin + (i + 0.5) * dz;
    const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    const w = pdf * dz;
    const ratio = Math.exp(drift + sigmaT * z);
    expCpmm += w * cpmmImpermanentLoss(ratio);
    expClmm += w * clmmImpermanentLoss(ratio, lowerRatio, upperRatio);
    if (ratio > lowerRatio && ratio < upperRatio) inRangeWeight += w;
    normSum += w;
  }

  const breach = computeOutOfRangeBreachProb(annualizedVol, horizonDays, lowerRatio, upperRatio);
  const endInRange = inRangeWeight / Math.max(1e-9, normSum);
  const timeInRangeProbPct =
    lowerRatio >= 1 || upperRatio <= 1
      ? Math.min(95, Math.max(2, endInRange * 100))
      : Math.min(100, Math.max(5, 0.5 * (1 + endInRange) * 100));

  return {
    expectedCpmmIlPct: (expCpmm / normSum) * 100,
    expectedClmmIlPct: (expClmm / normSum) * 100,
    timeInRangeProbPct,
    ...breach,
  };
}

export function computeExpectedLvrCostPct(
  annualizedVol: number,
  horizonDays: number,
  efficiencyMult: number,
  timeInRangeProbPct: number
): number {
  const tau = Math.max(1 / 365, horizonDays / 365);
  const varT = Math.max(0.0001, annualizedVol * annualizedVol * tau);
  const tir = Math.min(1, Math.max(0.05, timeInRangeProbPct / 100));
  const lvrFrac = 0.125 * varT * Math.max(1, efficiencyMult) * tir;
  return Math.min(95, lvrFrac * 100);
}

export function computeSigmaCoupledRebalanceDragPct(params: {
  annualizedVol: number;
  horizonDays: number;
  lowerRatio: number;
  upperRatio: number;
  firstPassageTouchProbPct: number;
  feeTierBps: number;
}): number {
  const tau = Math.max(1 / 365, params.horizonDays / 365);
  const sigmaT = Math.max(0.01, params.annualizedVol * Math.sqrt(tau));
  const bandLogWidth = Math.max(0.015, Math.log(Math.max(1.01, params.upperRatio) / Math.max(0.01, params.lowerRatio)));
  const diffusionExits = (sigmaT / bandLogWidth) ** 2;
  const expectedRebalances = Math.min(
    12,
    Math.max(0.25, (params.firstPassageTouchProbPct / 100) * Math.max(0.8, diffusionExits))
  );
  const singleRebalCostPct = Math.min(1.5, Math.max(0.08, params.feeTierBps / 100 / 2 + 0.05));
  return expectedRebalances * singleRebalCostPct;
}
