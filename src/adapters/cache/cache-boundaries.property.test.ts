import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { getCacheStore,withTtlCache } from '@/adapters/cache';

const t=1_700_000_000_000;
const ttl=30_000;
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(t);});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
function delayedRead(age:number,delay:number) {
  vi.setSystemTime(t+age);
  vi.spyOn(getCacheStore(),'get').mockImplementation(async <T>()=>{
    vi.setSystemTime(t+age+delay);
    return {value:'previous' as T,fetchedAt:t,expiresAt:t+ttl};
  });
}
describe('Cache freshness / storage delay / joined requests',()=>{
  it('uses time after an asynchronous read, including exact TTL expiry',async()=>{
    for(const left of [1,10,100]) for(const delta of [-1,0,1]){
      delayedRead(ttl-left,left+delta);
      const r=await withTtlCache('ttl-'+left+'-'+delta,ttl,async()=>'current');
      expect(r.data).toBe(delta<0?'previous':'current');
      expect(r.stale).toBe(false);
      vi.restoreAllMocks();
    }
  });
  it('does not use a fallback that expired during a failed refresh',async()=>{
    for(const duration of [1,100,12000]) for(const delta of [-1,0,1]) {
      const age=900_000-duration+delta;
      delayedRead(age,0);
      const reply=withTtlCache('fallback-'+duration+'-'+delta,ttl,async()=>{
        vi.setSystemTime(t+age+duration);
        throw new Error('unavailable');
      });
      if(delta<0) await expect(reply).resolves.toMatchObject({data:'previous',fetchedAt:t,stale:true});
      else await expect(reply).rejects.toThrow();
      vi.restoreAllMocks();
    }
  });
  it('does not re-date the fetched observation to a later storage commit',async()=>{
    for(const delay of [1,100,499]){
      vi.setSystemTime(t);
      vi.spyOn(getCacheStore(),'set').mockImplementation(async()=>{vi.setSystemTime(t+delay);});
      const r=await withTtlCache('write-'+delay,ttl,async()=>'observed');
      expect(r.fetchedAt).toBe(t);
      vi.restoreAllMocks();
    }
  });
  it('all joiners observe the same stale status and source time after one provider failure',async()=>{
    for(const n of [2,4,40]){
      delayedRead(60_000,0);
      const loader=vi.fn(async()=>{await Promise.resolve();throw new Error('timeout');});
      const all=await Promise.allSettled(Array.from({length:n},()=>withTtlCache('join-'+n,ttl,loader)));
      expect(loader).toHaveBeenCalledOnce();
      for(const r of all) expect(r).toMatchObject({status:'fulfilled',value:{data:'previous',stale:true,fetchedAt:t}});
      vi.restoreAllMocks();
    }
  });
  it('ignores invalid source timestamps rather than claiming a fresh measurement',async()=>{
    for(const fetchedAt of [NaN,Infinity,t+1,undefined]) {
      vi.spyOn(getCacheStore(),'get').mockImplementation(async <T>()=>({
        value:'unknown' as T,fetchedAt:fetchedAt as number,expiresAt:t+1000,
      }));
      const result=await withTtlCache('source-'+fetchedAt,ttl,async()=>'current');
      expect(result.data).toBe('current');
      vi.restoreAllMocks();
    }
  });
});
