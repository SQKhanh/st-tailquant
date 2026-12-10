import { estimatePeriodsPerYear, sortAndCleanOhlcv } from '../shared/ohlcv';
import type { OhlcvBar } from '../shared/types';
import {
  computeDynamicSlippageBps,
  computeTailRiskMetrics,
  computeUnderlyingDrawdownPct,
} from './friction';
import { buildStrategyIndicators, evaluateEntryExit } from './indicators';
import type {
  BacktestParams,
  BacktestResult,
  BacktestStrategyId,
  BacktestTrade,
  EquityPoint,
  StrategyBenchmarkRow,
} from './types';

function emptyResult(
  poolAddress: string,
  poolName: string,
  bars: OhlcvBar[],
  strategy: BacktestStrategyId
): BacktestResult {
  return {
    poolAddress,
    poolName,
    strategy,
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
    liquidityAssumptionNote: 'Spot reserve proxy (no historical TVL curve)',
    equityCurve: [],
    trades: [],
  };
}

export function runBacktest(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  params: BacktestParams
): BacktestResult {
  const bars = sortAndCleanOhlcv(rawBars);
  if (bars.length < 3) return emptyResult(poolAddress, poolName, bars, params.strategy);

  const indicators = buildStrategyIndicators(bars, params.paramOverrides);
  const initialCapital = Math.max(100, params.capitalUsd);
  const isBuyAndHold = params.strategy === 'buy_and_hold';
  const posPct = params.paramOverrides?.positionPct ?? params.positionPct;
  const positionFrac = isBuyAndHold ? 1.0 : Math.min(1, Math.max(0.05, posPct / 100));
  const feeRate = Math.max(0, params.feeBps) / 10_000;
  const slPct = params.paramOverrides?.stopLossPct ?? params.stopLossPct;
  const stopFrac = Math.max(0.005, slPct / 100);
  const useNextOpen = params.executionTiming === 'next_open';

  const nextBarFill = (idx: number): number => {
    const bar = bars[idx];
    const prev = idx > 0 ? bars[idx - 1] : undefined;
    if (prev && Math.abs(bar.open - prev.close) <= Math.max(1e-12, prev.close * 1e-6)) {
      return Math.max(1e-12, (bar.open + bar.high + bar.low + bar.close) / 4);
    }
    return bar.open;
  };

  let realizedGrossPnl = 0;
  let realizedFeeDrag = 0;
  let realizedSlipDrag = 0;
  let realizedNetPnl = 0;
  let pendingAction: 'enter' | 'exit' | null = null;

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

  const closeTrade = (idx: number, exitPrice: number, exitReason: BacktestTrade['exitReason']) => {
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
      exitTimestamp: bars[idx].timestamp,
      entryIso: new Date(openTrade.entryTimestamp * 1000).toISOString(),
      exitIso: new Date(bars[idx].timestamp * 1000).toISOString(),
      entryPrice: openTrade.entryPrice,
      exitPrice,
      sizeUsd: openTrade.sizeUsd,
      grossPnlUsd,
      feeUsd: totalFee,
      slippageUsd: totalSlip,
      netPnlUsd,
      netReturnPct: openTrade.sizeUsd > 0 ? (netPnlUsd / openTrade.sizeUsd) * 100 : 0,
      exitReason,
      barsHeld: idx - openTrade.entryIdx,
    });
    openTrade = null;
  };

  const createOpenTrade = (idx: number, fillPrice: number) => {
    const currentNetEquity = Math.max(10, initialCapital + realizedNetPnl);
    const sizeUsd = isBuyAndHold
      ? currentNetEquity
      : Math.min(currentNetEquity * positionFrac, Math.max(50, params.poolReserveUsd * 0.1));
    const entrySlipBps = computeDynamicSlippageBps(
      sizeUsd,
      params.poolReserveUsd,
      params.slippageMultiplier ?? 1
    );
    return {
      entryIdx: idx,
      entryTimestamp: bars[idx].timestamp,
      entryPrice: fillPrice,
      sizeUsd,
      entryFeeUsd: sizeUsd * feeRate,
      entrySlipUsd: sizeUsd * (entrySlipBps / 10_000),
    };
  };

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    if (useNextOpen && pendingAction === 'exit' && openTrade) {
      closeTrade(i, nextBarFill(i), 'signal');
      openTrade = null;
    } else if (useNextOpen && pendingAction === 'enter' && !openTrade) {
      openTrade = createOpenTrade(i, nextBarFill(i));
    }
    pendingAction = null;

    if (openTrade && !isBuyAndHold) {
      const stopPrice = openTrade.entryPrice * (1 - stopFrac);
      if (bar.low <= stopPrice) {
        closeTrade(i, Math.max(1e-12, Math.min(bar.open, stopPrice)), 'stop_loss');
        openTrade = null;
      }
    }

    const { enter, exit } = evaluateEntryExit(params.strategy, i, bars, indicators);
    const isLast = i === bars.length - 1;
    if (openTrade && (exit || isLast)) {
      if (!useNextOpen || isLast) {
        closeTrade(i, bar.close, isLast && !exit ? 'end_of_window' : 'signal');
        openTrade = null;
      } else {
        pendingAction = 'exit';
      }
    } else if (!openTrade && enter && !isLast) {
      if (!useNextOpen) openTrade = createOpenTrade(i, bar.close);
      else pendingAction = 'enter';
    }

    const unrealizedGross = openTrade ? openTrade.sizeUsd * (bar.close / openTrade.entryPrice - 1) : 0;
    const unrealizedEntryCosts = openTrade ? openTrade.entryFeeUsd + openTrade.entrySlipUsd : 0;
    const grossEquity = initialCapital + realizedGrossPnl + unrealizedGross;
    const netEquity = Math.max(0, initialCapital + realizedNetPnl + unrealizedGross - unrealizedEntryCosts);

    if (netEquity > peakNetEquity) peakNetEquity = netEquity;
    const drawdownPct = peakNetEquity > 0 ? ((peakNetEquity - netEquity) / peakNetEquity) * 100 : 0;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
    if (i > 0 && prevNetEquity > 0) barReturns.push((netEquity - prevNetEquity) / prevNetEquity);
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
    const stdR = Math.sqrt(barReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (barReturns.length - 1));
    if (stdR > 1e-10) sharpeRatio = (meanR / stdR) * Math.sqrt(periodsPerYear);
    const downsideDev = Math.sqrt(barReturns.reduce((acc, r) => acc + (r < 0 ? r * r : 0), 0) / barReturns.length);
    if (downsideDev > 1e-10) sortinoRatio = (meanR / downsideDev) * Math.sqrt(periodsPerYear);
  }

  const { var95Pct, cvar99Pct } = computeTailRiskMetrics(barReturns);
  const wins = trades.filter((t) => t.netPnlUsd > 0);
  const losses = trades.filter((t) => t.netPnlUsd < 0);
  const grossWins = wins.reduce((a, t) => a + t.netPnlUsd, 0);
  const grossLosses = Math.abs(losses.reduce((a, t) => a + t.netPnlUsd, 0));
  const underlyingReturnPct = bars[0].close > 0 ? ((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 100 : 0;
  const underlyingMaxDrawdownPct = computeUnderlyingDrawdownPct(bars);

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
    totalCostDragUsd: realizedFeeDrag + realizedSlipDrag,
    netPnlUsd: realizedNetPnl,
    netReturnPct: (realizedNetPnl / initialCapital) * 100,
    maxDrawdownPct,
    var95Pct,
    cvar99Pct,
    sharpeRatio,
    sortinoRatio,
    winRatePct: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? 99 : 0,
    tradeCount: trades.length,
    isDistressedPool: underlyingMaxDrawdownPct >= 40 || params.poolReserveUsd < 50_000,
    liquidityAssumptionNote: 'Spot reserve proxy (no historical TVL curve)',
    equityCurve,
    trades,
  };
}

const STRATEGY_LABELS: Record<BacktestStrategyId, string> = {
  ema_breakout: 'EMA (9/21) Momentum',
  rsi_reversion: 'RSI (14) Mean-Reversion',
  donchian_breakout: 'Donchian (20/10) Breakout',
  zscore_reversion: 'Z-Score Reversion',
  volume_regime: 'Volume Regime Filter',
  buy_and_hold: 'Buy & Hold Benchmark',
};

export function compareAllStrategies(
  poolAddress: string,
  poolName: string,
  rawBars: OhlcvBar[],
  baseParams: Omit<BacktestParams, 'strategy'>
): StrategyBenchmarkRow[] {
  const strategies: BacktestStrategyId[] = [
    'ema_breakout',
    'rsi_reversion',
    'donchian_breakout',
    'zscore_reversion',
    'volume_regime',
    'buy_and_hold',
  ];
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
