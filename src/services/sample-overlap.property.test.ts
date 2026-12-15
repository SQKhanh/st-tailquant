import { expect,it,vi } from 'vitest';
import { runBasketCohortMode } from './backtest-basket.service';
import { PRESET_TOKENS } from '@/domain/shared/presets';
const api=vi.hoisted(()=>({
  getPoolDetails:vi.fn(),getPoolOhlcv:vi.fn(),getDeadSolanaCohort:vi.fn(),getSolanaPoolsDiscovery:vi.fn(),
}));
vi.mock('@/adapters/coingecko',()=>api);
const wrap=(data:unknown)=>({data,stale:false,cached:false,fetchedAt:Date.now(),ageSeconds:0});
const bars=Array.from({length:6},(_,i)=>({
  timestamp:1700000000+i*86400,open:1,high:1,low:1,close:1,volume:1000,
}));
for(const custom of ['ready','short','failed']) it('partitions a pool seen by history + live + custom ('+custom+') once',async()=>{
  const {defaultPool:address,mint:baseMint}=PRESET_TOKENS[0];
  const pool={address,baseMint,name:'fixture',reserveUsd:50000,feeTierBps:25,volume24hUsd:5000};
  for(const repeated of [1,2,4]){
    api.getSolanaPoolsDiscovery.mockResolvedValueOnce(wrap({bluechips:[pool],trending:[pool],newPools:[],microLongTail:[]}));
    api.getDeadSolanaCohort.mockResolvedValueOnce(wrap({entries:[{pool:{...pool,cohortStatus:'DEAD_DELISTED'},bars}],totalInactiveSolana:200}));
    api.getPoolDetails.mockResolvedValueOnce(wrap(pool));
    if(custom==='failed') api.getPoolOhlcv.mockRejectedValueOnce(new Error('fixture'));
    else api.getPoolOhlcv.mockResolvedValueOnce(wrap(custom==='short'?bars.slice(0,5):bars));
    const r=await runBasketCohortMode({strategy:'buy_and_hold',timeframe:'day', aggregate:1,limit:6,capitalUsd:100,
      positionPct:50,feeBps:10,stopLossPct:8,slippageMultiplier:1,executionTiming:'next_open',customPoolsRaw:Array(repeated).fill(address).join(',')});
    expect(r.basket.runs.map(x=>x.poolAddress)).toEqual([address]);
    expect(r.basket.deadDelistedCount).toBe(1);
    expect(r.basket.cohortMeta?.candidateCount).toBe(1);
    expect(r.customPoolsRejected).not.toContain(address);
    expect(r.basket.cohortMeta?.partial).toBe(custom !== 'ready');
    expect(r.basket.cohortMeta?.sourceFailures).toHaveLength(custom === 'ready' ? 0 : 1);
    if (custom !== 'ready') expect(r.basket.cohortMeta?.sourceFailures[0]).toContain('using historical token candles');
    expect(r.basket.cohortMeta?.fetchFailures).not.toContain(address);
    expect(r.basket.cohortMeta?.skippedShortHistoryPools).not.toContain(address);
  }
});
