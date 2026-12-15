import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { getCacheStore } from '@/adapters/cache';
import { getPoolDetails,getPoolOhlcv,getSolanaPoolsDiscovery } from '@/adapters/coingecko/pools';
const upstream=vi.hoisted(()=>({cgFetch:vi.fn(),mapRawPool:vi.fn()}));
vi.mock('@/adapters/coingecko/client',()=>upstream);
beforeEach(()=>{
  vi.spyOn(getCacheStore(),'get').mockResolvedValue(null);
  vi.spyOn(getCacheStore(),'set').mockResolvedValue(undefined);
});
afterEach(()=>{vi.restoreAllMocks()});
it('rejects malformed active candles without turning unavailable into short histories',async()=>{
  for(const payload of [{data:{attributes:{ohlcv_list:[]}}},{},{data:{}},{data:{attributes:{ohlcv_list:null}}},null]){
    upstream.cgFetch.mockResolvedValueOnce(payload);
    const result=getPoolOhlcv('fixture');
    if(payload?.data?.attributes?.ohlcv_list)await expect(result).resolves.toMatchObject({data:[]});
    else await expect(result).rejects.toThrow();
  }
});
it('does not manufacture valid history from malformed rows inside a successful response', async () => {
  const row = [1_700_000_000, 1, 2, .5, 1.5, 10];
  for (const bad of [[], [0], [1,1,2,-1,1,1], [1,1,2,false,1,1], [1,1,2,' ',1,1],
    [1,1,2,1,1,-1], [1,1,0,.5,1,1], [1,1,2,'0xff',1,1], [null,1,2,1,1,1], [1,1,2,0,0], [1,1,Infinity,1,1], [1e15,1,2,1,1]]) {
    upstream.cgFetch.mockResolvedValueOnce({data: {attributes: {ohlcv_list: [row, bad]}}});
    await expect(getPoolOhlcv('fixture')).rejects.toThrow();
  }
});
it('accepts explicit zero and ordinary scientific notation without numeric coercion surprises', async () => {
  upstream.cgFetch.mockResolvedValueOnce({data: {attributes: {ohlcv_list: [['1700000000','1e-18',2,0,'1.25',0]]}}});
  const result = await getPoolOhlcv('fixture');
  expect(result.data).toEqual([{timestamp:1700000000, open:1e-18, high:2, low:0, close:1.25, volume:0}]);
});
it('preserves each of 16 masks of missing discovery arrays, distinct from valid empty arrays',async()=>{
  const names=['trending','new pools','megafilter','bluechips'];
  for(let mask=0;mask<16;++mask){
    const failed=names.filter((_,i)=>mask & (1<<i));
    for(const name of names)upstream.cgFetch.mockResolvedValueOnce(failed.includes(name)?{}:{data:[]});
    const result=getSolanaPoolsDiscovery();
    if(failed.length===4)await expect(result).rejects.toThrow();
    else await expect(result).resolves.toMatchObject({data:{sourceFailures:failed,bluechips:[],trending:[],newPools:[],microLongTail:[]}});
  }
});
it('[HIGH-01] prevents caller aborts on pool adapters from poisoning shared inflight cgFetch or subsequent callers', async () => {
  let resolveBar!: (val: unknown) => void;
  let resolvePool!: (val: unknown) => void;
  upstream.cgFetch.mockImplementation((path: string) =>
    path.includes('/ohlcv/')
      ? new Promise((r) => { resolveBar = r; })
      : new Promise((r) => { resolvePool = r; })
  );

  const acA = new AbortController();
  const acB = new AbortController();
  const ohlcvA = getPoolOhlcv('pool-abort-test', 'hour', 1, 24, acA.signal);
  const ohlcvB = getPoolOhlcv('pool-abort-test', 'hour', 1, 24, acB.signal);
  const detA = getPoolDetails('pool-abort-test', acA.signal);
  const detB = getPoolDetails('pool-abort-test', acB.signal);

  acA.abort();
  await expect(ohlcvA).rejects.toThrow('Request aborted by client');
  await expect(detA).rejects.toThrow('Request aborted by client');

  expect(upstream.cgFetch).toHaveBeenCalledTimes(2);
  for (const call of upstream.cgFetch.mock.calls) {
    expect(call.length).toBe(1);
  }

  resolveBar({ data: { attributes: { ohlcv_list: [[1_700_000_000, 10, 12, 9, 11, 100]] } } });
  upstream.mapRawPool.mockReturnValue({ address: 'pool-abort-test', reserveUsd: 50_000 });
  resolvePool({ data: { attributes: { address: 'pool-abort-test' } } });

  await expect(ohlcvB).resolves.toMatchObject({ data: [{ timestamp: 1_700_000_000, close: 11 }] });
  await expect(detB).resolves.toMatchObject({ data: { address: 'pool-abort-test' } });
});
