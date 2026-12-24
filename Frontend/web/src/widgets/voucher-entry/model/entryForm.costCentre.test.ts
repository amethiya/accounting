import type { VoucherDetailView } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { blankLine, buildEntry, entrySnapshot, voucherToEntry } from './entryForm.js';

const CENTRE = 'c1111111-1111-4111-8111-111111111111';
const voucher = {
  date: '2026-12-10', narration: null, reference: null, referenceDate: null,
  lines: [
    { ledger: { id: 'l1', name: 'Rent', groupName: 'Expenses' }, debit: '10.00', credit: '0.00', narration: null, costCentreId: CENTRE },
    { ledger: { id: 'l2', name: 'Cash', groupName: 'Cash' }, debit: '0.00', credit: '10.00', narration: null, costCentreId: null },
  ],
} as unknown as VoucherDetailView;

describe('cost centre on entry lines', () => {
  it('survives opening and saving an entry again', () => {
    const { body } = buildEntry(voucherToEntry(voucher));
    expect(body.lines[0]).toMatchObject({ costCentreId: CENTRE });
    expect(body.lines[1]).not.toHaveProperty('costCentreId');
  });
  it('counts as a change, but a blank line stays blank', () => {
    const before = voucherToEntry(voucher);
    const after = { ...before, lines: before.lines.map((l) => ({ ...l, costCentreId: '' })) };
    expect(entrySnapshot(after)).not.toBe(entrySnapshot(before));
    expect(buildEntry({ ...before, lines: [{ ...blankLine(), costCentreId: CENTRE }] }).body.lines).toEqual([]);
  });
});
