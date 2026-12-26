import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';
import type { AlertDraft } from '../../src/modules/notifications/notifications.types.js';

/** The morning check over real books: small suppliers' bills, tax notices and cash running short. */
const today = todayIst();
const day = (n: number) => addDays(today, n);
let h: Harness;
let pool: Pool;
let owner: Awaited<ReturnType<Harness['as']>>;
let companyId: string;
let check: (client: PoolClient, on: string) => Promise<AlertDraft[]>;

const alerts = async (on = today): Promise<AlertDraft[]> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    return await check(client, on);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
};
const good = async (reply: ReturnType<typeof owner.get>) => {
  const r = await reply;
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
const unique = (rows: AlertDraft[]) => [...new Map(rows.map((r) => [r.dedupeKey, r])).values()];

beforeAll(async () => {
  h = await startHarness();
  ({ pool } = await import('../../src/db/client.js'));
  const { companyDueAlerts, FirmTally } = await import('../../src/modules/notifications/notifications.due.js');
  check = (client, on) => companyDueAlerts(client, companyId, on, new FirmTally());
  owner = await h.as('business-owner');
  companyId = (await good(owner.get('/companies'))).data[0].id;
}, 60_000);
afterAll(() => h.close());

describe('the morning check', () => {
  it('tells the person handling a tax notice a week before, two days before and once when late', async () => {
    const { people } = await good(owner.get('/notices/people'));
    const made = await good(owner.post('/notices', { tax: 'gst', subject: 'Alert test', receivedOn: today, replyBy: day(10), handlerId: people[0].id }));
    const mine = async (n: number) => (await alerts(day(n))).filter((a) => a.entityId === made.id);
    expect(await mine(2)).toEqual([]);
    const [week] = await mine(3);
    expect(week).toMatchObject({ kind: 'notice_due', userId: people[0].id, params: { ref: made.code, title: 'Alert test', dueOn: day(10) }, link: { to: 'notice', companyId, noticeId: made.id } });
    expect(await mine(4)).toMatchObject([{ dedupeKey: week!.dedupeKey }]);
    const [near] = await mine(8);
    const [late] = await mine(11);
    expect(late!.kind).toBe('notice_late');
    expect(new Set([week, near, late].map((a) => a!.dedupeKey)).size).toBe(3);

    // With no person on it, everyone who deals with the tax office is told.
    await good(owner.put(`/notices/${made.id}`, { tax: 'gst', subject: 'Alert test', receivedOn: today, replyBy: day(10), handlerId: null, version: made.version }));
    expect((await mine(3)).length).toBeGreaterThan(1);
    const n = await good(owner.get(`/notices/${made.id}`));
    await good(owner.post(`/notices/${made.id}/reply`, { repliedOn: today, reply: 'Done', version: n.version }));
    expect(await mine(3)).toEqual([]);
  });

  it('counts small suppliers\' bills by their last day', async () => {
    const kinds = async (n: number) => unique((await alerts(day(n))).filter((a) => a.kind.startsWith('small_supplier'))).map((a) => [a.kind, a.params]);
    // The demo books already hold unpaid bills; every one of them is made to count from today.
    expect(await kinds(13)).toEqual([]);
    const { data: suppliers } = await good(owner.get('/small-suppliers/suppliers?pageSize=100'));
    for (const s of suppliers) await good(owner.put(`/small-suppliers/suppliers/${s.id}`, { size: 'micro', udyamNumber: 'UDYAM-MH-18-0099999', version: s.version }));
    const { data: bills } = await good(owner.get('/small-suppliers/bills?pageSize=100'));
    expect(bills.length).toBeGreaterThan(0);
    for (const b of bills) await good(owner.put(`/small-suppliers/bills/${b.type}/${b.id}/accepted`, { acceptedOn: today }));
    const count = bills.length;
    expect(await kinds(11)).toEqual([]);
    expect(await kinds(13)).toEqual([['small_supplier_due', { count, dueOn: day(15) }]]);
    expect(await kinds(16)).toEqual([['small_supplier_late', { count, dueOn: day(15) }]]);
    expect(await kinds(19)).toEqual([]);
  });

  it('warns about low cash once a week, and only when asked to', async () => {
    const low = async () => unique((await alerts()).filter((a) => a.kind === 'cash_low'));
    const { settings } = await good(owner.get('/cash-plan'));
    await good(owner.put('/cash-plan/settings', { minBalance: '999999999999', customerDelayDays: 0, warn: false, version: settings.version }));
    expect(await low()).toEqual([]);
    await good(owner.put('/cash-plan/settings', { minBalance: '999999999999', customerDelayDays: 0, warn: true, version: settings.version + 1 }));
    expect(await low()).toMatchObject([{ params: { dueOn: today }, link: { to: 'cashPlan', companyId } }]);
    await good(owner.put('/cash-plan/settings', { minBalance: '0', customerDelayDays: 0, warn: false, version: settings.version + 2 }));
  });

  it('reminds of a memo entry on its day, until it is in the books', async () => {
    const { data: ledgers } = await good(owner.get('/masters/ledgers?pageSize=100'));
    const [one, two] = ledgers.filter((l: { isSystem: boolean }) => !l.isSystem).slice(0, 2).length === 2 ? ledgers.filter((l: { isSystem: boolean }) => !l.isSystem) : ledgers;
    const memo = await good(
      owner.post('/accounting/memos', { type: 'journal', date: today, remindOn: day(5), narration: 'Rent to be agreed', lines: [{ ledgerId: one.id, debit: '100.00', credit: '0' }, { ledgerId: two.id, debit: '0', credit: '100.00' }] }),
    );
    const mine = async (n: number) => (await alerts(day(n))).filter((a) => a.entityId === memo.id);
    expect(await mine(4)).toEqual([]);
    expect((await mine(5))[0]).toMatchObject({ kind: 'memo_due', params: { ref: memo.code, dueOn: day(5) }, link: { to: 'memo', companyId, memoId: memo.id } });
    await good(owner.post(`/accounting/memos/${memo.id}/convert`, { version: memo.version, date: today }));
    expect(await mine(5)).toEqual([]);
  });

  it('tells about a post-dated cheque the day before it can go to the bank', async () => {
    const { data: parties } = await good(owner.get('/masters/parties?pageSize=100'));
    const customer = parties.find((p: { partyType: string }) => p.partyType !== 'supplier');
    const { data: banks } = await good(owner.get('/masters/bank-accounts'));
    const cheque = { date: today, counterparty: { kind: 'party', partyId: customer.id }, amount: '500.00', instrument: 'cheque', cheque: { number: '004512', date: day(20), bank: 'State Bank' }, cashBankLedgerId: banks[0].ledgerId };
    await good(owner.post('/banking/receipts', cheque));
    const mine = async (n: number) => unique((await alerts(day(n))).filter((a) => a.kind === 'cheques_to_deposit' && a.params.dueOn === day(20)));
    expect(await mine(18)).toEqual([]);
    const [told] = await mine(19);
    expect(told).toMatchObject({ params: { count: 1, dueOn: day(20) }, link: { to: 'cheques', companyId } });
    expect((await mine(20))[0]!.dedupeKey).toBe(told!.dedupeKey);
  });
});
