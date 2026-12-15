import { describe, expect, it } from 'vitest';
import { evaluateLpPools, simulateLpScenario } from './lp/evaluator';
import { buildRangeWidthFrontier } from './lp/path-replay';
import { estimatePeriodsPerYear } from './shared/ohlcv';
import { computeStrategyStatistics } from './backtest/statistics';
import { buildWalletRiskReport } from './portfolio/risk-engine';
import { consolidateMultiWalletRisk } from './portfolio/rollup';
import { computeWalletStressScenarios } from './portfolio/stress';
import { analyzeDerivativesDivergence } from './execution/flow-derivatives';
import { buildExecutionDepthMatrix, type ExecutionMatrixAssetInput } from './execution/matrix';
import type { SolanaPoolSummary } from './shared/types';

const lpPool = {
  name: 'Synthetic', address: 'lp', dex: 'orca_clmm', feeTierBps: 5,
  reserveUsd: 2e6, volume24hUsd: 1e5,
} as SolanaPoolSummary;
const bars = (n:number, step:number, amplitude:number) => Array.from({ length: n }, (_, i) => {
  const close = 1 + amplitude * Math.sin(i/6);
  return {timestamp: 1700000000 + i * step, open:close, high:close*1.001, low:close*0.999, close, volume: 5e4};
});

describe('Historical LP, wallet and depth regressions', () => {
  it('halts range fees at and outside boundaries and compares against original-composition HODL', () => {
    for (const [lowerRatio,upperRatio] of [[0.5,0.75],[0.5,1],[0.75,1.25],[1,1.25],[1.25,1.5]]) {
      for (const capitalUsd of [100, 12345, 1000000]) {
        const ev = evaluateLpPools([lpPool],0.5,capitalUsd,30,lowerRatio,upperRatio,{lp:0.018})[0];
        expect(ev.pairAnnualVolPct).toBeCloseTo(1.8, 8);
        if (lowerRatio >= 1 || upperRatio <= 1) {
          expect([ev.effectiveRangeFeeAprPct,ev.expectedLvrCostPct,ev.expectedClmmIlHorizonPct,ev.rebalanceDragPct,ev.netClmmEdgeAfterLvrPct]).toEqual([0,0,0,0,0]);
        }
        for (const shockPct of [-90,-50,-25,-15,0,15,25,50,150]) {
          const s = simulateLpScenario({capitalUsd,shockPct,lowerRatio,upperRatio,horizonDays:30,fullRangeFeeAprPct:8,effectiveRangeFeeAprPct:20});
          if (s.priceRatio <= lowerRatio || s.priceRatio >= upperRatio) expect(s.clmmFeesAccruedUsd).toBe(0);
          expect(s.clmmInstantValueUsd-s.clmmHodlValueUsd).toBeCloseTo(s.clmmIlUsd,6);
          expect(s.clmmBasePct+s.clmmQuotePct).toBeCloseTo(100,6);
          expect(s.clmmIlUsd).toBeLessThanOrEqual(1e-6);
        }
      }
    }
  });
  it('does not flatten narrow and wide bands for a low-volatility pair', () => {
    for (const n of [168,720]) for (const amplitude of [0.001,0.005,0.009]) {
      const f = buildRangeWidthFrontier({bars:bars(n,3600,amplitude),capitalUsd:10000,fullRangeFeeAprPct:0.6,
        feeTierBps:5,reserveUsd:5e6,horizonDays:n/24});
      expect(new Set(f.rows.map(r=>r.clmmMultiplier.toFixed(2))).size).toBeGreaterThanOrEqual(4);
      expect(new Set(f.rows.map(r=>r.feeAprPct.toFixed(4))).size).toBeGreaterThanOrEqual(4);
    }
  });
  it('keeps NAV beyond the display limit and conserves shares after mint/address deduplication', () => {
    for (const count of [1,39,40,41,55,150]) {
      const wallets = [1,2,3].map(w => buildWalletRiskReport('wallet'+w,0,Array.from({length:count},(_,i)=>({
        mint:'mint'+i, symbol:'A'+i,name:'A',uiAmount:i+w,priceUsd:w/10,poolReserveUsd:1e6,mintAuthorityActive:false,freezeAuthorityActive:false,
      }))));
      const combined = wallets.reduce((total,w)=>total+w.totalValueUsd,0);
      for(const inputs of [wallets,[wallets[2],wallets[0],wallets[1],wallets[2]]]) {
        const r=consolidateMultiWalletRisk(inputs,computeWalletStressScenarios);
        expect(r.consolidatedReport.totalValueUsd).toBeCloseTo(combined,6);
        expect(r.walletBreakdown.reduce((s,w)=>s+w.shareOfCombinedPct,0)).toBeCloseTo(100,6);
        expect(r.consolidatedReport.trueExitValueUsd).toBeLessThanOrEqual(combined+1e-6);
      }
    }
  });
  it('uses correct annualized periods and no DSR evidence for a flat no-trade sample', () => {
    for (const step of [900,3600,14400,86400]) {
      const xs=bars(12,step,0);
      expect(estimatePeriodsPerYear(xs)).toBe(365*86400/step);
      const s=computeStrategyStatistics({bars:xs, equityCurve:xs.map(b=>({timestamp:b.timestamp,iso:'',price:1,netEquity:100,grossEquity:100,drawdownPct:0})),
        observedAnnualSharpe:0,trialAnnualSharpes:[0],historicalVar95Pct:0,historicalCvar99Pct:0,tradeCount:0});
      expect(s.dsrVerdict).toBe('N_A');
    }
  });
  it('does not attach an equity contract to its tokenized version and normalizes scaled perpetuals', () => {
    for(const symbol of ['NVDA','MSFT','TSLA']) {
      const t = {market:'fictional',symbol:symbol+'USDT',price:100,open_interest:250000,funding_rate:0,contract_type:'perpetual'};
      expect(analyzeDerivativesDivergence([t],symbol+'x',100).venueCount).toBe(0);
      for(const factor of [1000,10000,100000]) {
        const r=analyzeDerivativesDivergence([{...t,symbol:String(factor)+'SOLUSDT',price:100*factor}],'SOL',100);
        expect(r.venueCount).toBe(1);
        expect(r.avgDexBasisBps).toBeCloseTo(0,6);
      }
    }
  });
  it('excludes missing and failed orders from ranking endpoints and dispersion', () => {
    for(const usd of [1000,1001,25000,5e6]) {
      const asset = (symbol:string,slippageBps:number|null): ExecutionMatrixAssetInput=>({
        symbol,name:symbol,mint:symbol,poolAddress:symbol,badge:'',isRwa:false,reserveUsd:1e6,poolVolume24hUsd:2e6,
        referencePriceUsd:1,crossVenueBasisBps:0,barsHourly:[],
        points:[{orderUsd:usd, slippageBps, unroutable:slippageBps===null, inputAmountUi:usd,expectedOutUi:usd,jupiterOutUi:usd,
          effectivePrice:1,referencePrice:1,hiddenCostUsd:0,jupiterPriceImpactPct:0,routeLabels:[]}],
      });
      const valid=[asset('A',9),asset('B',50)];
      for (const invalid of [asset('C',null),{...asset('C',2),referencePriceUsd:null}]) {
        for(const xs of [[invalid,...valid],[...valid,invalid]]) {
          const m=buildExecutionDepthMatrix(xs,usd,'sell');
          expect([m.bestSymbol,m.worstSymbol,m.dispersionBps]).toEqual(['A','B',41]);
          expect(m.rows.find(r=>r.symbol==='C')?.savingsUsd).toBeNull();
        }
      }
    }
  });
});
