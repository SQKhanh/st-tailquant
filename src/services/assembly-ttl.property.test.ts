import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {getCacheStore} from '@/adapters/cache';
import {runBasketCohortMode} from '@/services/backtest-basket.service';
import {PRESET_POOLS} from '@/domain/shared/presets';
const upstream=vi.hoisted(()=>({cgFetch:vi.fn(),mapRawPool:vi.fn()}));
vi.mock('@/adapters/coingecko/client',()=>upstream);
const t=1_700_000_000_000;
const six=Array.from({length:6},(_,i)=>[1690000000+i*86400,1,1,1,1,100]);
const bars=six.map(([timestamp])=>({timestamp,open:1,high:1,low:1,close:1,volume:100}));
const [a,b]=PRESET_POOLS.slice(0,2).map(p=>({...p,name:'fixture',reserveUsd:50000,feeTierBps:25,volume24hUsd:5000}));
type Entry={value:unknown,fetchedAt:number,expiresAt:number};
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']})});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers()});
for(const source of ['discovery','detail','bars','short','nested','cohort'])it('accounts for late '+source+' expiry while assembling',async()=>{
  for(const left of [1,200])for(const offset of [-1,0,1]){
    vi.setSystemTime(t);
    const db=new Map<string,Entry>();
    const store=getCacheStore();
    vi.spyOn(store,'get').mockImplementation(async <T>(key:string)=>(db.get(key) as {value:T,fetchedAt:number,expiresAt:number})??null);
    vi.spyOn(store,'set').mockImplementation(async(key,entry)=>{db.set(key,entry);});
    const seed=(key:string,value:unknown,aged:boolean,ttl=60_000)=>{
      const fetchedAt=aged?t+left-ttl:t;
      db.set(key,{value,fetchedAt,expiresAt:fetchedAt+ttl});
    };
    seed('pools:discovery:v4',{bluechips:[a,b],trending:[],newPools:[],microLongTail:[],sourceFailures:[]},source==='discovery');
    seed('pool:'+a.address,a,source==='detail');
    seed('ohlcv:v2:'+a.address+':day:1:6:usd',source==='short'?bars.slice(0,5):bars,['bars','short'].includes(source));
    const nestedAge=source==='nested'?90_000-left:0;
    seed('deadcohort:v4:day:1:6',{entries:[],fetchFailures:[],skippedShortHistoryPools:[],totalInactiveSolana:0,
      stale:false,directoryUnavailable:false,oldestBars:t-nestedAge,freshUntil:t+90_000-nestedAge},source==='cohort',120_000);
    const calls:string[]=[];
    upstream.cgFetch.mockImplementation(async(path:string)=>{
      calls.push(path);
      if(!path.includes(b.address))throw new Error('unexpected miss: '+path);
      await new Promise<void>(resolve=>setImmediate(resolve));
      vi.setSystemTime(t+left+offset);
      return {data:{attributes:{ohlcv_list:six}}};
    });
    const result=await runBasketCohortMode({strategy:'buy_and_hold',timeframe:'day',aggregate:1,limit:6,capitalUsd:100,
      positionPct:50,feeBps:10,stopLossPct:8,slippageMultiplier:1,executionTiming:'next_open',customPoolsRaw:source==='detail'?a.address:''});
    const meta=result.basket.cohortMeta!;
    expect(calls).toHaveLength(1);
    expect(result.basket.poolCount).toBe(source==='short'?1:2);
    expect(meta.partial).toBe(false);
    const expectedT=t+left-(source==='nested'?90_000:source==='cohort'?120_000:60_000);
    expect(result.fetchedAt).toBe(expectedT);
    expect(meta.oldestInputAt).toBe(new Date(expectedT).toISOString());
    expect(meta.sampledAt).toBe(new Date(t+left+offset).toISOString());
    expect([result.stale,meta.stale]).toEqual([offset>=0,offset>=0]);
    vi.restoreAllMocks();
  }
});
