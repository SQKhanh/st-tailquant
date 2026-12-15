import { describe, expect, it } from 'vitest';
import type { SolanaPoolSummary } from '@/domain/shared/types';
import { orderNotional, orderTiers, referenceForMint } from './execution-input';

describe('Identical notional and reference policy for individual quotes, matrix and brief', () => {
  it('keeps exact whole-dollar edge orders or fails explicitly', () => {
    for (const amount of [100,101,999,1000,1001,4999,5001,24999,25001,5_000_000]) {
      expect(orderNotional(String(amount))).toBe(amount);
      expect(orderTiers(amount).filter(x => x === amount)).toHaveLength(1);
    }
    for (const amount of [99,100.1,-1,5_000_001,Infinity,NaN,'junk','0x100','0X100','1e3','100.0','+500','1_000','   ']) {
      expect(() => orderNotional(amount)).toThrow();
    }
  });
  it('falls back only to a matching side and only with a positive finite price', () => {
    const pool = { baseMint:'A',quoteMint:'B',basePriceUsd:20,quotePriceUsd:10 } as SolanaPoolSummary;
    for (const bad of [-5,0,Infinity,NaN,null,undefined]) {
      expect(referenceForMint('A',bad,pool)).toBe(20);
      expect(referenceForMint('B',bad,pool)).toBe(10);
      expect(referenceForMint('C',bad,pool)).toBeNull();
    }
    expect(referenceForMint('A',25,pool)).toBe(25);
  });
});
