import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { getCacheStore } from '@/adapters/cache';
import { getDeadSolanaCohort } from '@/adapters/coingecko/inactive-cohort';
import { DEAD_COHORT_SEED_MINTS } from '@/domain/shared/presets';
const upstream=vi.hoisted(()=>({cgFetch:vi.fn(), mapRawPool:vi.fn()}));
vi.mock('@/adapters/coingecko/client',()=>upstream);
const t=1_700_000_000_000;
const mint=DEAD_COHORT_SEED_MINTS[0].mint;
const empty={data:{attributes:{ohlcv_list:[]}}};
const six={data:{attributes:{ohlcv_list:Array.from({length:6},(_,i)=>[1690000000+i*86400,1,1,1,1,100])}}};
const dir={totalInactiveGlobal:0,totalInactiveSolana:0,inactiveByMint:{},sampleMints:[]};
type Entry={value:unknown,fetchedAt:number,expiresAt:number};
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(t);});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
const memory=()=>{
  const db=new Map<string,Entry>();
  const store=getCacheStore();
  vi.spyOn(store,'get').mockImplementation(async <T>(key:string)=>(db.get(key) as {value:T,fetchedAt:number,expiresAt:number})??null);
  vi.spyOn(store,'set').mockImplementation(async(key,entry)=>{db.set(key,entry);});
  upstream.cgFetch.mockReset();
  return db;
};
describe('Independent nested source availability and observation times',()=>{
  it('distinguishes an empty directory from missing or malformed payload',async()=>{
    for(const payload of [[],{},null,{status:'unavailable'}]){
      memory();
      upstream.cgFetch.mockImplementation(async(path:string)=>path.startsWith('/coins/')?payload:empty);
      const r=await getDeadSolanaCohort('day',1,6);
      expect(r.data.directoryUnavailable).toBe(!Array.isArray(payload));
      expect(r.data.skippedShortHistoryPools.length).toBe(DEAD_COHORT_SEED_MINTS.length);
      vi.restoreAllMocks();
    }
  });
  it('distinguishes explicit empty from missing candle lists',async()=>{
    for(const payload of [empty,{},null,{data:{attributes:{ohlcv_list:null}}},{status:'unavailable'}]){
      memory();
      upstream.cgFetch.mockImplementation(async(path:string)=>path.startsWith('/coins/')?[]:payload);
      const r=await getDeadSolanaCohort('day',1,6);
      const ids=DEAD_COHORT_SEED_MINTS.map(x=>x.mint);
      expect(r.data.fetchFailures).toEqual(payload===empty?[]:ids);
      expect(r.data.skippedShortHistoryPools).toEqual(payload===empty?ids:[]);
      vi.restoreAllMocks();
    }
  });
  it('preserves minimum source time even when the only aged observation is a short or unmatched series',async()=>{
    for(const dirAge of [1,120_000,3_599_999])for(const barAge of [0,1,89_999,90_000,899_999])for(const kind of ['short','unmatched']){
      const db=memory();
      db.set('cg:inactive:solana:v2',{value:dir,fetchedAt:t-dirAge,expiresAt:t-dirAge+3_600_000});
      const bars=kind==='short'?[]:six.data.attributes.ohlcv_list.map(([timestamp])=>({timestamp,open:1,high:1,low:1,close:1,volume:100}));
      db.set('tokohlcv:v2:'+mint+':day:1:6:1',{value:bars,fetchedAt:t-barAge,expiresAt:t-barAge+90_000});
      upstream.cgFetch.mockImplementation(async(path:string)=>{
        if(path.includes(mint))throw new Error('missing');
        return empty;
      });
      const r=await getDeadSolanaCohort('day',1,6);
      expect(r.data.stale).toBe(barAge>=90_000);
      expect(r.data.oldestBars).toBe(t-Math.max(dirAge,barAge));
      expect(r.data.fetchFailures).toEqual(kind==='short'?[]:[mint]);
      expect(r.data.skippedShortHistoryPools.length+r.data.fetchFailures.length).toBe(DEAD_COHORT_SEED_MINTS.length);
      vi.restoreAllMocks();
    }
  });
});
