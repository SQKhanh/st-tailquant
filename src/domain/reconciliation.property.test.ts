import { describe, expect, it } from 'vitest';
import { classifyCohortPool, runBasketBacktest } from './backtest/basket';
import type { BacktestStrategyId } from './backtest/types';
import { prioritizeWalletMintsForPricing } from './portfolio/risk-engine';
import { SOL_MINT, USDC_MINT } from './shared/presets';
import type { SolanaPoolSummary } from './shared/types';
import { fmtPct, formatSignedUsd } from './shared/format';

const strategies: BacktestStrategyId[] = [
  'ema_breakout', 'rsi_reversion', 'donchian_breakout', 'zscore_reversion', 'volume_regime', 'buy_and_hold',
];
function pool(id: number): SolanaPoolSummary {
  return {
    address: String(id), name: 'test', dex: 'test', baseMint: 'test', quoteMint: SOL_MINT,
    baseSymbol: 'test', quoteSymbol: 'SOL', basePriceUsd: 1, quotePriceUsd: 10, reserveUsd: 500 * 10 ** id,
    volume24hUsd: 0, volume1hUsd: 0, priceChange24hPct: 0, priceChange1hPct: 0, buys24h: 0,
    sells24h: 0, poolCreatedAt: null, feeTierBps: 25, isAnomalyFlagged: false,
  };
}
function checkNear(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-8 + 1e-10 * Math.abs(expected));
}

describe('Accountable evidence, fixed seed 0x20beef', () => {
  it('reconciles equal-weight cash, fees, gap, union calendar and spot floors across all six strategies', () => {
    let seed = 0x20beef;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    for (let i = 0; i < 72; ++i) {
      const capitalUsd = [100, 1234.56, 25000, 5000000][Math.floor(i / 12) % 4];
      const entries = Array.from({length: 1 + (i % 5)}, (_, j) => {
        const p = pool(j);
        if (i % 7 === 0 || j === 1) p.cohortStatus = 'DEAD_DELISTED';
        const count = 27 + Math.floor(random() * 42);
        const bars = Array.from({length: count}, (_, t) => {
          const open = 1 + random() * 20;
          const close = t === count - 1 && (i + j) % 2 ? 0.001 : 1 + random() * 20;
          return { timestamp: 1650000000 + 3600 * (t + j * 50), open, close, high: Math.max(open, close),
            low: Math.min(open, close), volume: 500 + random() * 20000 };
        });
        return { pool: p, bars };
      });
      const params = {
        capitalUsd, strategy: strategies[i % 6], executionTiming: (i % 12 < 6 ? 'close' : 'next_open') as 'close' | 'next_open',
        feeBps: Math.round(random() * 500), slippageMultiplier: 1 + (i % 3), stopLossPct: 8, positionPct: 100,
      };
      const b = runBasketBacktest(entries, params);
      expect(b.runs).toHaveLength(entries.length);
      expect(b.poolCount).toBe(b.survivorCount + b.distressedCount);
      const net = b.runs.reduce((acc, r) => acc + r.result.netPnlUsd, 0);
      const final = b.combinedEquityCurve.at(-1)!;
      checkNear(final.unbiasedNetEquity, capitalUsd + net);
      checkNear(final.unbiasedGrossEquity, capitalUsd + net + b.totalCostDragUsd);
      checkNear(b.unbiasedNetReturnPct * capitalUsd / 100, net);
      expect(b.combinedEquityCurve.every(pt => pt.unbiasedNetEquity >= 0 && pt.drawdownPct <= 100 + 1e-9)).toBe(true);
      expect(b.combinedEquityCurve).toHaveLength(new Set(entries.flatMap(e => e.bars.map(bar => bar.timestamp))).size);
      const survivors = b.runs.filter(row => !row.isDistressed);
      if (survivors.length === 0) {
        expect([b.survivorshipBiasGapPct, b.assetSurvivorshipGapPct, final.survivorEquity]).toEqual([null, null, null]);
      } else {
        const survivorMean = survivors.reduce((acc, r) => acc + r.netReturnPct, 0) / survivors.length;
        checkNear(b.survivorshipBiasGapPct!, survivorMean - b.unbiasedNetReturnPct);
        checkNear(final.survivorEquity!, capitalUsd * (1 + survivorMean / 100));
      }
    }
  });

  it('does not classify a positive return as collapsed, while confirmed inactive status wins', () => {
    for (let i = 0; i < 100; ++i) {
      const p = pool(i % 5);
      expect(classifyCohortPool(p, (i + 1) / 1000, 100 - i)).toBe('SURVIVOR');
      expect(classifyCohortPool({...p, cohortStatus:'DEAD_DELISTED'}, 5 * i, 100 - i)).toBe('DEAD_DELISTED');
    }
  });

  it('retains SOL, stable and quoted priorities under duplicate wallet noise and cap changes', () => {
    for (const limit of [3, 25, 40, 150]) {
      for (const k of [0, 1, 250, 500]) {
        const noise = Array.from({length:k}, (_, i) => 'noise' + String(i % 250));
        const xs = prioritizeWalletMintsForPricing([...noise, 'priced', USDC_MINT, SOL_MINT, ...noise], ['priced'], limit);
        expect(xs.slice(0, 3)).toEqual([SOL_MINT, USDC_MINT, 'priced']);
        expect(new Set(xs).size).toBe(xs.length);
        expect(xs.length).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('does not render signed zero in percent or dollars for any sub-half-cent step', () => {
    for (let i = -49; i <= 49; ++i) {
      expect(fmtPct(i / 10000)).toBe('0.00%');
      expect(formatSignedUsd(i / 10000)).toBe('$0.00');
    }
  });
});
