import type {
  BacktestParams,
  BacktestResult,
  BacktestStrategyId,
  BacktestTrade,
  BasketBacktestResult,
  BasketPoolRun,
  EquityPoint,
  OhlcvBar,
  SolanaPoolSummary,
  StrategyBenchmarkRow,
} from './types';

function computeEma(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

function computeRollingStats(values: number[], lookback: number): { mean: number[]; std: number[] } {
  const mean = new Array<number>(values.length).fill(0);
  const std = new Array<number>(values.length).fill(0);
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - lookback + 1);
    const slice = values.slice(start, i + 1);
    const m = slice.reduce((a, b) => a + b, 0) / slice.length;
    mean[i] = m;
    if (slice.length > 1) {
      const variance = slice.reduce((acc, x) => acc + (x - m) ** 2, 0) / (slice.length - 1);
      std[i] = Math.sqrt(variance);
    }
  }
  return { mean, std };
}

function computeRollingAvg(values: number[], lookback: number): number[] {
  const out = new Array<number>(values.length).fill(0);
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - lookback + 1);
    const slice = values.slice(start, i + 1);
    out[i] = slice.reduce((a, b) => a + b, 0) / slice.length;
  }
  return out;
}

export function sortAndCleanOhlcv(rawBars: OhlcvBar[]): OhlcvBar[] {
  const byTs = new Map<number, OhlcvBar>();
  for (const b of rawBars) {
    if (
      Number.isFinite(b.timestamp) &&
      Number.isFinite(b.close) &&
      b.close > 0 &&
      Number.isFinite(b.open) &&
      b.open > 0 &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low)
    ) {
      byTs.set(b.timestamp, {
        timestamp: b.timestamp,
        open: b.open,
        high: Math.max(b.high, b.open, b.close),
        low: Math.min(b.low, b.open, b.close),
        close: b.close,
        volume: Math.max(0, Number.isFinite(b.volume) ? b.volume : 0),
      });
    }
  }
  return Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
}

export function computeDynamicSlippageBps(
  positionUsd: number,
  poolReserveUsd: number,
  stressMultiplier = 1
): number {
  const safeReserve = Math.max(poolReserveUsd, 500);
  const ratio = Math.max(0, positionUsd) / safeReserve;
  const mult = Math.max(0.5, stressMultiplier);
  // Base 2 bps spread + constant-product price impact ~ 10000 * (dx / reserve)
  return Math.min(2500, (2 + ratio * 10000) * mult);
}

/**
 * Historical per-bar Value at Risk (95%) and Expected Shortfall / CVaR (99%/tail avg).
 * Returned as positive loss percentages (e.g. 2.40 means 2.40% tail loss).
 */
export function computeTailRiskMetrics(barReturns: number[]): {
  var95Pct: number;
  cvar99Pct: number;
} {
  if (barReturns.length < 4) return { var95Pct: 0, cvar99Pct: 0 };
  const sorted = [...barReturns].sort((a, b) => a - b); // ascending (worst negative first)
  const varIdx = Math.min(sorted.length - 1, Math.max(0, Math.floor(0.05 * sorted.length)));
  const varReturn = sorted[varIdx];
  const var95Pct = varReturn < 0 ? Math.abs(varReturn) * 100 : 0;

  // Tail average over worst max(1, floor(2%..5%)) negative returns (strictly >= VaR)
  const tailCount = Math.max(1, Math.floor(0.03 * sorted.length));
  const tailSlice = sorted.slice(0, tailCount);
  const avgTail = tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length;
  const cvar99Pct = avgTail < 0 ? Math.max(var95Pct, Math.abs(avgTail) * 100) : 0;

  return { var95Pct, cvar99Pct };
}

export function computeUnderlyingDrawdownPct(bars: OhlcvBar[]): number {
  if (bars.length === 0) return 0;
  let peak = bars[0].high;
  let maxDd = 0;
  for (const b of bars) {
    if (b.high > peak) peak = b.high;
    if (peak > 0) {
      const dd = ((peak - b.low) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }
  return maxDd;
}

function estimatePeriodsPerYear(bars: OhlcvBar[], fallbackSec = 3600): number {
  if (bars.length < 3) return (365 * 86400) / fallbackSec;
  const diffs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const dt = bars[i].timestamp - bars[i - 1].timestamp;
    if (dt > 0) diffs.push(dt);
  }
  if (diffs.length === 0) return (365 * 86400) / fallbackSec;
  diffs.sort((a, b) => a - b);
  const medianDt = diffs[Math.floor(diffs.length / 2)];
  return (365 * 86400) / Math.max(60, medianDt);
}

function evaluateEntryExit(
  strategy: BacktestStrategyId,
  i: number,
  bars: OhlcvBar[],
  indicators: {
    ema9: number[];
    ema21: number[];
    ema12: number[];
    zMean: number[];
    zStd: number[];
    volAvg: number[];
  }
): { enter: boolean; exit: boolean } {
  if (i < 5) return { enter: false, exit: false };
  const c = bars[i].close;
  const prevC = bars[i - 1].close;

  if (strategy === 'ema_breakout') {
    const enter = indicators.ema9[i] > indicators.ema21[i] && c > prevC;
    const exit = indicators.ema9[i] < indicators.ema21[i];
    return { enter, exit };
  }

  if (strategy === 'zscore_reversion') {
    const sd = indicators.zStd[i];
    const z = sd > 0 ? (c - indicators.zMean[i]) / sd : 0;
    return {
      enter: z <= -1.35,
      exit: z >= 0.25,
    };
  }

  // volume_regime: enter on liquidity/volume surge above short trend
  const volRatio = indicators.volAvg[i] > 0 ? bars[i].volume / indicators.volAvg[i] : 0;
  return {
    enter: volRatio >= 1.5 && c > indicators.ema12[i],
    exit: c < indicators.ema12[i] * 0.992,
  };
}

export function runBacktest(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  params: BacktestParams
): BacktestResult {
  const bars = sortAndCleanOhlcv(rawBars);
  if (bars.length < 3) {
    return {
      poolAddress,
      poolName,
      strategy: params.strategy,
      barCount: bars.length,
      startTimestamp: bars[0]?.timestamp ?? 0,
      endTimestamp: bars[bars.length - 1]?.timestamp ?? 0,
      underlyingReturnPct: 0,
      underlyingMaxDrawdownPct: 0,
      grossPnlUsd: 0,
      grossReturnPct: 0,
      feeDragUsd: 0,
      slippageDragUsd: 0,
      totalCostDragUsd: 0,
      netPnlUsd: 0,
      netReturnPct: 0,
      maxDrawdownPct: 0,
      var95Pct: 0,
      cvar99Pct: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      winRatePct: 0,
      profitFactor: 0,
      tradeCount: 0,
      isDistressedPool: false,
      equityCurve: [],
      trades: [],
    };
  }

  const closes = bars.map((b) => b.close);
  const volumes = bars.map((b) => b.volume);
  const ema9 = computeEma(closes, 9);
  const ema12 = computeEma(closes, 12);
  const ema21 = computeEma(closes, 21);
  const { mean: zMean, std: zStd } = computeRollingStats(closes, 20);
  const volAvg = computeRollingAvg(volumes, 20);

  const indicators = { ema9, ema12, ema21, zMean, zStd, volAvg };
  const initialCapital = Math.max(100, params.capitalUsd);
  const positionFrac = Math.min(1, Math.max(0.05, params.positionPct / 100));
  const feeRate = Math.max(0, params.feeBps) / 10_000;
  const stopFrac = Math.max(0.005, params.stopLossPct / 100);

  let realizedGrossPnl = 0;
  let realizedFeeDrag = 0;
  let realizedSlipDrag = 0;
  let realizedNetPnl = 0;

  let openTrade: {
    entryIdx: number;
    entryTimestamp: number;
    entryPrice: number;
    sizeUsd: number;
    entryFeeUsd: number;
    entrySlipUsd: number;
  } | null = null;

  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];
  let peakNetEquity = initialCapital;
  let maxDrawdownPct = 0;
  const barReturns: number[] = [];
  let prevNetEquity = initialCapital;

  const closeTrade = (
    exitIdx: number,
    exitPrice: number,
    exitReason: BacktestTrade['exitReason']
  ) => {
    if (!openTrade) return;
    const grossPnlUsd = openTrade.sizeUsd * (exitPrice / openTrade.entryPrice - 1);
    const exitNotional = Math.max(0, openTrade.sizeUsd + grossPnlUsd);
    const exitFeeUsd = exitNotional * feeRate;
    const exitSlipBps = computeDynamicSlippageBps(
      exitNotional,
      params.poolReserveUsd,
      params.slippageMultiplier ?? 1
    );
    const exitSlipUsd = exitNotional * (exitSlipBps / 10_000);

    const totalFee = openTrade.entryFeeUsd + exitFeeUsd;
    const totalSlip = openTrade.entrySlipUsd + exitSlipUsd;
    const netPnlUsd = grossPnlUsd - totalFee - totalSlip;

    realizedGrossPnl += grossPnlUsd;
    realizedFeeDrag += totalFee;
    realizedSlipDrag += totalSlip;
    realizedNetPnl += netPnlUsd;

    trades.push({
      id: trades.length + 1,
      poolAddress,
      poolName,
      entryTimestamp: openTrade.entryTimestamp,
      exitTimestamp: bars[exitIdx].timestamp,
      entryIso: new Date(openTrade.entryTimestamp * 1000).toISOString(),
      exitIso: new Date(bars[exitIdx].timestamp * 1000).toISOString(),
      entryPrice: openTrade.entryPrice,
      exitPrice,
      sizeUsd: openTrade.sizeUsd,
      grossPnlUsd,
      feeUsd: totalFee,
      slippageUsd: totalSlip,
      netPnlUsd,
      netReturnPct: openTrade.sizeUsd > 0 ? (netPnlUsd / openTrade.sizeUsd) * 100 : 0,
      exitReason,
      barsHeld: exitIdx - openTrade.entryIdx,
    });
    openTrade = null;
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];

    // Check intrabar stop-loss if in position
    if (openTrade) {
      const stopPrice = openTrade.entryPrice * (1 - stopFrac);
      if (bar.low <= stopPrice) {
        const fillStop = Math.min(bar.open, stopPrice);
        closeTrade(i, Math.max(1e-12, fillStop), 'stop_loss');
      }
    }

    const { enter, exit } = evaluateEntryExit(params.strategy, i, bars, indicators);
    const isLast = i === bars.length - 1;

    if (openTrade && (exit || isLast)) {
      closeTrade(i, bar.close, isLast && !exit ? 'end_of_window' : 'signal');
    } else if (!openTrade && enter && !isLast) {
      const currentNetEquity = Math.max(10, initialCapital + realizedNetPnl);
      const unconstrainedSize = currentNetEquity * positionFrac;
      // Enforce DEX pool depth cap (<= 10% of pool reserve TVL) so thin pools do not over-compound unrealistically
      const liquidityCapUsd = Math.max(50, params.poolReserveUsd * 0.1);
      const sizeUsd = Math.min(unconstrainedSize, liquidityCapUsd);
      const entryFeeUsd = sizeUsd * feeRate;
      const entrySlipBps = computeDynamicSlippageBps(
        sizeUsd,
        params.poolReserveUsd,
        params.slippageMultiplier ?? 1
      );
      const entrySlipUsd = sizeUsd * (entrySlipBps / 10_000);
      openTrade = {
        entryIdx: i,
        entryTimestamp: bar.timestamp,
        entryPrice: bar.close,
        sizeUsd,
        entryFeeUsd,
        entrySlipUsd,
      };
    }

    // Mark-to-market equity for curve
    let unrealizedGross = 0;
    let unrealizedEntryCosts = 0;
    if (openTrade) {
      unrealizedGross = openTrade.sizeUsd * (bar.close / openTrade.entryPrice - 1);
      unrealizedEntryCosts = openTrade.entryFeeUsd + openTrade.entrySlipUsd;
    }

    const grossEquity = initialCapital + realizedGrossPnl + unrealizedGross;
    const netEquity = Math.max(
      0,
      initialCapital + realizedNetPnl + unrealizedGross - unrealizedEntryCosts
    );

    if (netEquity > peakNetEquity) peakNetEquity = netEquity;
    const drawdownPct = peakNetEquity > 0 ? ((peakNetEquity - netEquity) / peakNetEquity) * 100 : 0;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;

    if (i > 0 && prevNetEquity > 0) {
      barReturns.push((netEquity - prevNetEquity) / prevNetEquity);
    }
    prevNetEquity = netEquity;

    equityCurve.push({
      timestamp: bar.timestamp,
      iso: new Date(bar.timestamp * 1000).toISOString(),
      price: bar.close,
      grossEquity,
      netEquity,
      drawdownPct,
    });
  }

  const periodsPerYear = estimatePeriodsPerYear(bars, params.timeframeSeconds ?? 3600);
  let sharpeRatio = 0;
  let sortinoRatio = 0;
  if (barReturns.length > 2) {
    const meanR = barReturns.reduce((a, b) => a + b, 0) / barReturns.length;
    const variance =
      barReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (barReturns.length - 1);
    const stdR = Math.sqrt(variance);
    if (stdR > 1e-10) {
      sharpeRatio = (meanR / stdR) * Math.sqrt(periodsPerYear);
    }
    const downsideSq =
      barReturns.reduce((acc, r) => acc + (r < 0 ? r * r : 0), 0) / barReturns.length;
    const downsideDev = Math.sqrt(downsideSq);
    if (downsideDev > 1e-10) {
      sortinoRatio = (meanR / downsideDev) * Math.sqrt(periodsPerYear);
    }
  }

  const { var95Pct, cvar99Pct } = computeTailRiskMetrics(barReturns);
  const wins = trades.filter((t) => t.netPnlUsd > 0);
  const losses = trades.filter((t) => t.netPnlUsd < 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const grossWins = wins.reduce((a, t) => a + t.netPnlUsd, 0);
  const grossLosses = Math.abs(losses.reduce((a, t) => a + t.netPnlUsd, 0));
  const profitFactor =
    grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? 99 : 0;

  const firstClose = bars[0].close;
  const lastClose = bars[bars.length - 1].close;
  const underlyingReturnPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const underlyingMaxDrawdownPct = computeUnderlyingDrawdownPct(bars);
  const isDistressedPool =
    underlyingMaxDrawdownPct >= 40 || params.poolReserveUsd < 50_000;

  const totalCostDragUsd = realizedFeeDrag + realizedSlipDrag;

  return {
    poolAddress,
    poolName,
    strategy: params.strategy,
    barCount: bars.length,
    startTimestamp: bars[0].timestamp,
    endTimestamp: bars[bars.length - 1].timestamp,
    underlyingReturnPct,
    underlyingMaxDrawdownPct,
    grossPnlUsd: realizedGrossPnl,
    grossReturnPct: (realizedGrossPnl / initialCapital) * 100,
    feeDragUsd: realizedFeeDrag,
    slippageDragUsd: realizedSlipDrag,
    totalCostDragUsd,
    netPnlUsd: realizedNetPnl,
    netReturnPct: (realizedNetPnl / initialCapital) * 100,
    maxDrawdownPct,
    var95Pct,
    cvar99Pct,
    sharpeRatio,
    sortinoRatio,
    winRatePct,
    profitFactor,
    tradeCount: trades.length,
    isDistressedPool,
    equityCurve,
    trades,
  };
}

const STRATEGY_LABELS: Record<BacktestStrategyId, string> = {
  ema_breakout: 'EMA (9/21) Momentum',
  zscore_reversion: 'Z-Score Reversion',
  volume_regime: 'Volume Regime Filter',
};

export function compareAllStrategies(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  baseParams: Omit<BacktestParams, 'strategy'>
): StrategyBenchmarkRow[] {
  const strategies: BacktestStrategyId[] = ['ema_breakout', 'zscore_reversion', 'volume_regime'];
  const cap = Math.max(100, baseParams.capitalUsd);
  return strategies
    .map((strat) => {
      const res = runBacktest(poolAddress, poolName, rawBars, { ...baseParams, strategy: strat });
      return {
        strategy: strat,
        label: STRATEGY_LABELS[strat],
        grossReturnPct: res.grossReturnPct,
        costDragPct: (res.totalCostDragUsd / cap) * 100,
        netReturnPct: res.netReturnPct,
        maxDrawdownPct: res.maxDrawdownPct,
        var95Pct: res.var95Pct,
        cvar99Pct: res.cvar99Pct,
        sharpeRatio: res.sharpeRatio,
        sortinoRatio: res.sortinoRatio,
        tradeCount: res.tradeCount,
        winRatePct: res.winRatePct,
      };
    })
    .sort((a, b) => b.netReturnPct - a.netReturnPct);
}

/**
 * Strict economic cohort classifier so positively surging assets (+400% rallies) or healthy
 * multi-million-dollar pools are NEVER mislabeled COLLAPSED.
 */
export function classifyCohortPool(
  pool: SolanaPoolSummary,
  underlyingReturnPct: number,
  underlyingMaxDrawdownPct: number
): BasketPoolRun['cohortStatus'] {
  if (
    pool.cohortStatus === 'DEAD_DELISTED' ||
    (pool.isInactiveSource && pool.category === 'delisted_dead' && pool.cohortStatus !== 'DRAWDOWN_COLLAPSED')
  ) {
    return 'DEAD_DELISTED';
  }
  if (underlyingReturnPct > 0) {
    return 'SURVIVOR';
  }
  const hasRealCollapse =
    (underlyingReturnPct <= -35 && (underlyingMaxDrawdownPct >= 70 || pool.reserveUsd < 25_000)) ||
    (pool.reserveUsd < 10_000 && underlyingReturnPct <= -10);
  if (hasRealCollapse) {
    return 'DRAWDOWN_COLLAPSED';
  }
  return 'SURVIVOR';
}

export function runBasketBacktest(
  entries: Array<{ pool: SolanaPoolSummary; bars: OhlcvBar[] }>,
  baseParams: Omit<BacktestParams, 'poolReserveUsd'>,
  meta?: { totalInactiveSolanaTracked?: number }
): BasketBacktestResult {
  const validEntries = entries.filter((e) => e.bars.length >= 6);
  const count = validEntries.length;
  if (count === 0) {
    return {
      strategy: baseParams.strategy,
      poolCount: 0,
      survivorCount: 0,
      distressedCount: 0,
      deadDelistedCount: 0,
      customInjectedCount: 0,
      distressedRatePct: 0,
      totalInactiveSolanaTracked: meta?.totalInactiveSolanaTracked,
      unbiasedGrossReturnPct: 0,
      unbiasedNetReturnPct: 0,
      survivorOnlyNetReturnPct: 0,
      survivorshipBiasGapPct: 0,
      unbiasedAssetReturnPct: 0,
      survivorAssetReturnPct: 0,
      assetSurvivorshipGapPct: 0,
      totalCostDragUsd: 0,
      totalFeeDragUsd: 0,
      totalSlippageDragUsd: 0,
      weightedMaxDrawdownPct: 0,
      runs: [],
      combinedEquityCurve: [],
    };
  }

  const perPoolCapital = Math.max(100, baseParams.capitalUsd) / count;
  const runs: BasketPoolRun[] = validEntries.map(({ pool, bars }) => {
    const res = runBacktest(pool.address, pool.name, bars, {
      ...baseParams,
      capitalUsd: perPoolCapital,
      feeBps: baseParams.feeBps > 0 ? baseParams.feeBps : pool.feeTierBps,
      poolReserveUsd: pool.reserveUsd,
    });

    const cohortStatus = classifyCohortPool(
      pool,
      res.underlyingReturnPct,
      res.underlyingMaxDrawdownPct
    );
    const isDistressed = cohortStatus !== 'SURVIVOR';
    return {
      poolAddress: pool.address,
      poolName: pool.name,
      dex: pool.dex,
      category: pool.category ?? 'trending',
      cohortStatus,
      isInactiveSource: Boolean(pool.isInactiveSource),
      isCustomInjected: Boolean(pool.isCustomInjected),
      reserveUsd: pool.reserveUsd,
      volume24hUsd: pool.volume24hUsd,
      underlyingReturnPct: res.underlyingReturnPct,
      underlyingMaxDrawdownPct: res.underlyingMaxDrawdownPct,
      grossReturnPct: res.grossReturnPct,
      costDragPct: (res.totalCostDragUsd / perPoolCapital) * 100,
      netReturnPct: res.netReturnPct,
      maxDrawdownPct: res.maxDrawdownPct,
      tradeCount: res.tradeCount,
      isDistressed,
      result: res,
    };
  });

  const distressedRuns = runs.filter((r) => r.isDistressed);
  const deadDelistedRuns = runs.filter((r) => r.cohortStatus === 'DEAD_DELISTED');
  const survivorRuns = runs.filter((r) => !r.isDistressed);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const unbiasedGrossReturnPct = avg(runs.map((r) => r.grossReturnPct));
  const unbiasedNetReturnPct = avg(runs.map((r) => r.netReturnPct));
  const survivorOnlyNetReturnPct =
    survivorRuns.length > 0 ? avg(survivorRuns.map((r) => r.netReturnPct)) : unbiasedNetReturnPct;
  const survivorshipBiasGapPct = survivorOnlyNetReturnPct - unbiasedNetReturnPct;

  const unbiasedAssetReturnPct = avg(runs.map((r) => r.underlyingReturnPct));
  const survivorAssetReturnPct =
    survivorRuns.length > 0
      ? avg(survivorRuns.map((r) => r.underlyingReturnPct))
      : unbiasedAssetReturnPct;
  const assetSurvivorshipGapPct = survivorAssetReturnPct - unbiasedAssetReturnPct;

  const totalFeeDragUsd = runs.reduce((acc, r) => acc + r.result.feeDragUsd, 0);
  const totalSlippageDragUsd = runs.reduce((acc, r) => acc + r.result.slippageDragUsd, 0);
  const totalCostDragUsd = totalFeeDragUsd + totalSlippageDragUsd;

  // Build aligned equity curve: newly launched pools hold idle cash pre-launch;
  // dead/delisted pools freeze at terminal realized equity after ceasing to trade.
  const maxLen = Math.max(...runs.map((r) => r.result.equityCurve.length));
  const longestRun = runs.reduce((best, r) =>
    r.result.equityCurve.length > best.result.equityCurve.length ? r : best
  );
  const combinedEquityCurve: BasketBacktestResult['combinedEquityCurve'] = [];
  let peakUnbiased = baseParams.capitalUsd;
  let weightedMaxDrawdownPct = 0;

  for (let idx = 0; idx < maxLen; idx++) {
    const sampleAt = (r: BasketPoolRun, key: 'netEquity' | 'grossEquity') => {
      const len = r.result.equityCurve.length;
      if (r.isInactiveSource && len < maxLen) {
        const clampedIdx = Math.min(idx, len - 1);
        return r.result.equityCurve[clampedIdx]?.[key] ?? perPoolCapital;
      }
      const offset = maxLen - len;
      if (idx < offset) return perPoolCapital;
      return r.result.equityCurve[idx - offset]?.[key] ?? perPoolCapital;
    };

    const unbiasedNetEquity = runs.reduce((acc, r) => acc + sampleAt(r, 'netEquity'), 0);
    const unbiasedGrossEquity = runs.reduce((acc, r) => acc + sampleAt(r, 'grossEquity'), 0);
    const survivorSource = survivorRuns.length > 0 ? survivorRuns : runs;
    const survivorAvgScale =
      survivorSource.reduce((acc, r) => acc + sampleAt(r, 'netEquity') / perPoolCapital, 0) /
      survivorSource.length;
    const survivorEquity = baseParams.capitalUsd * survivorAvgScale;

    if (unbiasedNetEquity > peakUnbiased) peakUnbiased = unbiasedNetEquity;
    const dd = peakUnbiased > 0 ? ((peakUnbiased - unbiasedNetEquity) / peakUnbiased) * 100 : 0;
    if (dd > weightedMaxDrawdownPct) weightedMaxDrawdownPct = dd;

    combinedEquityCurve.push({
      index: idx,
      iso: longestRun.result.equityCurve[idx]?.iso ?? '',
      unbiasedNetEquity,
      unbiasedGrossEquity,
      survivorEquity,
      drawdownPct: dd,
    });
  }

  return {
    strategy: baseParams.strategy,
    poolCount: runs.length,
    survivorCount: survivorRuns.length,
    distressedCount: distressedRuns.length,
    deadDelistedCount: deadDelistedRuns.length,
    customInjectedCount: runs.filter((r) => r.isCustomInjected).length,
    distressedRatePct: (distressedRuns.length / runs.length) * 100,
    totalInactiveSolanaTracked: meta?.totalInactiveSolanaTracked,
    unbiasedGrossReturnPct,
    unbiasedNetReturnPct,
    survivorOnlyNetReturnPct,
    survivorshipBiasGapPct,
    unbiasedAssetReturnPct,
    survivorAssetReturnPct,
    assetSurvivorshipGapPct,
    totalCostDragUsd,
    totalFeeDragUsd,
    totalSlippageDragUsd,
    weightedMaxDrawdownPct,
    runs,
    combinedEquityCurve,
  };
}
