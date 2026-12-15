import { expect, it } from 'vitest';
import { buildUnifiedAuditBundle } from '@/domain/export/audit-bundle';
import { buildExecutiveBriefCsv, buildExecutiveBriefMarkdown } from '@/domain/export/serializers';
import { briefSlot, solanaSlot } from '@/domain/shared/slot';
import { buildBriefCsvExport, buildBriefMarkdownSummary } from './briefExport';

const generatedAt = '2023-06-01T00:00:04.200Z';
const receivedAt = '2023-06-01T00:00:00.007Z';

function outputs(value: unknown, timestamp: unknown = receivedAt) {
  const slot = value as number;
  const slotObservedAtIso = timestamp as string;
  const legacy = { generatedAtIso: generatedAt, slot, slotObservedAtIso };
  const view = {
    generatedAt, slot, slotObservedAtIso, basket: null, matrix: null,
    lpTop: null, lpVolPct: 0, lpDailyVolPct: 0, topRwas: [], wallet: null, walletStress: [],
  };
  return [
    buildBriefMarkdownSummary(view), buildBriefCsvExport(view),
    buildExecutiveBriefMarkdown(legacy), buildExecutiveBriefCsv(legacy),
  ];
}

it('all slot renderers reject malformed metadata; the audit bundle never rounds it to a new ID', () => {
  const invalid: unknown[] = [
    0, -0, -1, Number.MIN_VALUE, Infinity, NaN, null, undefined, '456', '', [123],
    true, false, { toString: null }, 2 ** 53, Number.MAX_VALUE,
  ];
  const valid = [1, 333_444_555, Number.MAX_SAFE_INTEGER];
  for (let i = 1; i < 50; i++) {
    const n = 2 ** i;
    valid.push(n - 1, n + 1);
    invalid.push(-n, n + 0.5, String(n));
  }
  for (const [values, verified] of [[invalid, false], [valid, true]] as const) {
    for (const raw of values) {
      const expected = verified ? raw : null;
      expect(solanaSlot(raw)).toBe(expected);
      const bundle = buildUnifiedAuditBundle({ desk: 'execution', inputs: {}, outputs: {}, solanaSlot: raw as number });
      expect(bundle.solanaSlot).toBe(expected);
      for (const text of outputs(raw)) {
        expect(text).not.toContain('Live RPC');
        if (verified) {
          expect(text).toContain('RPC observed ' + receivedAt);
          expect(text.replaceAll(',', '')).toContain(String(raw));
        } else {
          expect(text).toContain('N/A');
          expect(text).toContain('RPC observation unavailable');
          expect(text).not.toContain(receivedAt);
        }
      }
    }
  }
});

it('distinguishes a valid legacy slot from an unavailable timestamp and never borrows report time', () => {
  for (const badTime of [
    null, false, 1, {}, '', 'not a time', '2023-02-30T12:00:00.000Z',
    '2023-06-01T00:00:04.201Z', '2023-06-01T00:00:04+00:00',
  ]) {
    for (const text of outputs(333_444, badTime)) {
      expect(text).toContain('RPC time unavailable');
      expect(text.replaceAll(',', '')).toContain('333444');
      expect(text.split(generatedAt)).toHaveLength(2);
    }
  }
  const now = Date.parse(generatedAt);
  expect(briefSlot(42, generatedAt, generatedAt, now)).toMatchObject({ slot: 42, at: generatedAt });
  expect(briefSlot(42, generatedAt, generatedAt, now - 1).at).toBeNull();
  expect(briefSlot(42, receivedAt, undefined, now).at).toBeNull();
  expect(briefSlot(42, undefined, generatedAt, now).at).toBeNull();
});
