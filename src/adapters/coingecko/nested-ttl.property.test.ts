import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { getCacheStore } from '@/adapters/cache';
import { getDeadSolanaCohort } from '@/adapters/coingecko/inactive-cohort';
import { DEAD_COHORT_SEED_MINTS } from '@/domain/shared/presets';
const upstream=vi.hoisted(()=>({cgFetch:vi.fn(), mapRawPool:vi.fn()}));
vi.mock('@/adapters/coingecko/client',()=>upstream);
const t=1_700_000_000_000;
const mint=DEAD_COHORT_SEED_MINTS[0].mint;
const empty={data:{attributes:{ohlcv_list:[]}}};
const dir={totalInactiveGlobal:0,totalInactiveSolana:0,inactiveByMint:{},sampleMints:[]};
type Entry={value:unknown,fetchedAt:number,expiresAt:number};
beforeEach(()=>{vi.useFakeTimers();});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
for(const aged of ['bars','directory']) it('does not present expired nested '+aged+' as current through an outer cache hit',async()=>{
  for(const left of [1,20,1_000])for(const offset of [-1,0,1]){
    vi.setSystemTime(t);
    const db=new Map<string,Entry>();
    const store=getCacheStore();
    vi.spyOn(store,'get').mockImplementation(async <T>(key:string)=>(db.get(key) as {value:T,fetchedAt:number,expiresAt:number})??null);
    vi.spyOn(store,'set').mockImplementation(async(key,entry)=>{db.set(key,entry);});
    const dirAge=aged==='directory'?3_600_000-left:0, barAge=aged==='bars'?90_000-left:0;
    db.set('cg:inactive:solana:v2',{value:dir,fetchedAt:t-dirAge,expiresAt:t-dirAge+3_600_000});
    db.set('tokohlcv:v2:'+mint+':day:1:6:1',{value:[],fetchedAt:t-barAge,expiresAt:t-barAge+90_000});
    upstream.cgFetch.mockResolvedValue(empty);
    const first=await getDeadSolanaCohort('day',1,6);
    expect(first.data.stale||first.stale).toBe(false);
    expect(first.data.oldestBars).toBe(t-Math.max(dirAge,barAge));
    vi.setSystemTime(t+left+offset);
    upstream.cgFetch.mockRejectedValue(new Error('source offline'));
    const second=await getDeadSolanaCohort('day',1,6);
    const unavailable=second.data.directoryUnavailable||second.data.fetchFailures.length>0;
    expect(second.data.stale||second.stale||unavailable).toBe(offset>=0);
    vi.restoreAllMocks();
  }
});
