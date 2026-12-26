import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness, TestCompany } from './helpers/specialist.js';

/** T-6504: memo entries stay outside the books until they become a voucher. */
let h: Harness;
let c: TestCompany;
let other: TestCompany;
let body: Record<string, unknown>;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  other = await h.company([]);
  const [rent, cash] = [await c.ledgerId('Rent'), await c.ledgerId('Cash')];
  body = { type: 'payment', date: '2025-06-01', narration: 'Shop rent, amount not agreed', lines: [{ ledgerId: rent, debit: '900.00', credit: '0' }, { ledgerId: cash, debit: '0', credit: '900.00' }] };
}, 60_000);
afterAll(async () => h.close());

const make = (over: object = {}) => c.ok(c.post('/accounting/memos', { ...body, ...over }));

describe('memo entries', () => {
  it('are numbered on their own and change no balance', async () => {
    const memo = await make({ remindOn: '2025-07-01' });
    expect(memo).toMatchObject({ code: 'MEMO-00001', status: 'open', amount: '900.00', remindOn: '2025-07-01', voucher: null });
    expect(memo.lines.map((l: { ledger: { name: string } }) => l.ledger.name)).toEqual(['Rent', 'Cash']);
    expect(await c.balance('Rent')).toBe('0.00');
    expect((await c.ok(c.get('/accounting/vouchers?status=all'))).total).toBe(0);
  });

  it('must balance and name ledgers of this company', async () => {
    const lines = body['lines'] as Array<{ ledgerId: string; debit: string; credit: string }>;
    expect((await c.post('/accounting/memos', { ...body, lines: [lines[0], { ...lines[1], credit: '800.00' }] })).status).toBeGreaterThanOrEqual(400);
    expect((await c.post('/accounting/memos', { ...body, lines: [lines[0], { ...lines[1], ledgerId: await other.ledgerId('Cash') }] })).status).toBeGreaterThanOrEqual(400);
  });

  it('become a draft voucher once, and open again when that draft is thrown away', async () => {
    const memo = await make();
    const done = await c.ok(c.post(`/accounting/memos/${memo.id}/convert`, { version: memo.version, date: '2025-06-20' }));
    expect(done).toMatchObject({ status: 'in_books', voucher: { status: 'draft', number: null } });
    expect((await c.post(`/accounting/memos/${memo.id}/convert`, { version: done.version, date: '2025-06-20' })).status).toBe(409);
    expect((await c.put(`/accounting/memos/${memo.id}`, { ...body, version: done.version })).status).toBe(409);
    const voucher = await c.ok(c.get(`/accounting/vouchers/${done.voucher.id}`));
    expect(voucher).toMatchObject({ date: '2025-06-20', type: 'payment', narration: 'Shop rent, amount not agreed' });

    await c.ok(c.post(`/accounting/vouchers/${voucher.id}/discard`, { expectedVersion: voucher.version }));
    const open = await c.ok(c.get(`/accounting/memos/${memo.id}`));
    expect(open).toMatchObject({ status: 'open', voucher: null });
    const again = await c.ok(c.post(`/accounting/memos/${memo.id}/convert`, { version: open.version, date: '2025-06-21' }));
    const next = await c.ok(c.get(`/accounting/vouchers/${again.voucher.id}`));
    await c.ok(c.post(`/accounting/vouchers/${next.id}/post`, { expectedVersion: next.version }));
    const rows = JSON.stringify(await c.ok(c.get('/accounting/day-book?dateFrom=2025-06-21&dateTo=2025-06-21')));
    expect(rows).toContain('900.00');
    expect((await c.ok(c.get(`/accounting/memos/${memo.id}`))).voucher.status).toBe('posted');
  });

  it('can be changed or cancelled while they wait, and are found by status', async () => {
    const memo = await make({ narration: 'Old words' });
    const changed = await c.ok(c.put(`/accounting/memos/${memo.id}`, { ...body, narration: 'New words', version: memo.version }));
    expect(changed.narration).toBe('New words');
    expect((await c.post(`/accounting/memos/${memo.id}/cancel`, { version: memo.version })).status).toBe(409);
    expect((await c.ok(c.post(`/accounting/memos/${memo.id}/cancel`, { version: changed.version }))).status).toBe('cancelled');
    const cancelled = await c.ok(c.get('/accounting/memos?status=cancelled&search=new%20words'));
    expect(cancelled.data.map((m: { id: string }) => m.id)).toEqual([memo.id]);
  });

  it('are not seen from another company', async () => {
    const memo = await make();
    expect((await other.get(`/accounting/memos/${memo.id}`)).status).toBe(404);
    expect((await other.ok(other.get('/accounting/memos'))).total).toBe(0);
  });
});
