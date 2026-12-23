import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let cash: string;
let loan: { id: string; version: number; [key: string]: unknown };

const body = (over: object = {}) => ({ name: 'SBI term loan', kind: 'business', principal: '500000', annualRate: '10', months: 60, startDate: '2025-04-01', firstDueDate: '2025-05-01', ...over });
const pay = (over: object = {}) => ({ kind: 'emi', date: '2025-05-01', principal: '6457.33', interest: '4166.67', charges: '0', paidFromLedgerId: cash, version: loan.version, ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['loans']);
  cash = await c.ledgerId('Cash');
}, 60_000);
afterAll(() => h.close());

describe('loans', () => {
  it('is closed while the feature is off and to a role without it', async () => {
    const off = await h.company([]);
    expect((await off.get('/loans')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
    expect((await (await h.as('sales-user')).get('/loans')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });

  it('checks dates, the instalment and personal loans', async () => {
    const early = await c.post('/loans', body({ firstDueDate: '2025-03-01' }));
    expect(Object.keys(early.body.error.fieldIssues)).toEqual(['firstDueDate']);
    const small = await c.post('/loans', body({ emi: '4000' }));
    expect(Object.keys(small.body.error.fieldIssues)).toEqual(['emi']);
    const personal = await c.post('/loans', body({ kind: 'personal', receivedInLedgerId: cash }));
    expect(Object.keys(personal.body.error.fieldIssues)).toEqual(['receivedInLedgerId']);
  });

  it('records the money received and works out the instalments', async () => {
    loan = await c.ok(c.post('/loans', body({ receivedInLedgerId: cash })));
    expect(loan).toMatchObject({ emi: '10624.00', outstanding: '500000.00', nextDueDate: '2025-05-01', ledger: { name: 'SBI term loan' } });
    expect(loan['upcoming']).toHaveLength(60);
    expect(await c.balance('SBI term loan')).toBe('-500000.00');
    expect(await c.balance('Cash')).toBe('500000.00');
  });

  it('splits an instalment into principal and interest in the books', async () => {
    loan = await c.ok(c.post(`/loans/${loan.id}/repayments`, pay({ charges: '100' })));
    expect(loan).toMatchObject({ outstanding: '493542.67', paidCount: 1, nextDueDate: '2025-06-01' });
    expect(await c.balance('Interest on Loans')).toBe('4166.67');
    expect(await c.balance('Loan Charges')).toBe('100.00');
    expect(await c.balance('SBI term loan')).toBe('-493542.67');
    expect(await c.outOfBalance()).toBe('0.00');
  });

  it('refuses a stale version, too much, an earlier date and a missing account', async () => {
    expect((await c.post(`/loans/${loan.id}/repayments`, pay({ version: 1 }))).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    expect((await c.post(`/loans/${loan.id}/repayments`, pay({ principal: '500000' }))).body.error.reason).toBe('LOAN_PAYMENT_TOO_LARGE');
    expect(Object.keys((await c.post(`/loans/${loan.id}/repayments`, pay({ date: '2025-04-30' }))).body.error.fieldIssues)).toEqual(['date']);
    expect(Object.keys((await c.post(`/loans/${loan.id}/repayments`, pay({ paidFromLedgerId: null }))).body.error.fieldIssues)).toEqual(['paidFromLedgerId']);
  });

  it('takes an early payment either way and gives the old instalment back when undone', async () => {
    const early = { kind: 'prepayment', date: '2025-05-10', principal: '100000', interest: '0' };
    const shorter = await c.ok(c.post(`/loans/${loan.id}/repayments`, pay(early)));
    expect(shorter.emi).toBe('10624.00');
    expect(shorter.upcoming.length).toBeLessThan(50);
    const first = shorter.repayments[0].id;
    expect((await c.post(`/loans/${loan.id}/repayments/${first}/undo`, { reason: 'x', version: shorter.version })).body.error.reason).toBe('LOAN_REPAYMENT_NOT_LATEST');
    loan = await c.ok(c.post(`/loans/${loan.id}/repayments/${shorter.repayments[1].id}/undo`, { reason: 'Wrong amount', version: shorter.version }));
    expect(loan['outstanding']).toBe('493542.67');

    const smaller = await c.ok(c.post(`/loans/${loan.id}/repayments`, pay({ ...early, afterPrepayment: 'smaller' })));
    expect(Number(smaller.emi)).toBeLessThan(9000);
    expect(smaller.upcoming).toHaveLength(59);
    loan = await c.ok(c.post(`/loans/${loan.id}/repayments/${smaller.repayments[1].id}/undo`, { reason: 'Changed my mind', version: smaller.version }));
    expect(loan['emi']).toBe('10624.00');
    expect(await c.balance('SBI term loan')).toBe('-493542.67');
  });

  it('applies a new rate to what is left and then blocks undoing older repayments', async () => {
    loan = await c.ok(c.post(`/loans/${loan.id}/rate`, { effectiveOn: '2025-06-01', annualRate: '12', emi: null, version: loan.version }));
    expect(loan).toMatchObject({ annualRate: '12', outstanding: '493542.67' });
    expect(loan['rateChanges']).toHaveLength(1);
    expect((loan['upcoming'] as { interest: string }[])[0]!.interest).toBe('4935.43');
    expect((loan['repayments'] as { canUndo: boolean }[])[0]!.canUndo).toBe(false);
  });

  it('closes a loan paid in full and reports the year', async () => {
    const small = await c.ok(c.post('/loans', body({ name: 'Short loan', principal: '1000', months: 2, annualRate: '12' })));
    const paid = await c.ok(c.post(`/loans/${small.id}/repayments`, { kind: 'prepayment', date: '2025-05-01', principal: '1000', interest: '10', paidFromLedgerId: cash, version: small.version }));
    expect(paid).toMatchObject({ status: 'closed', nextDueDate: null, upcoming: [] });
    expect((await c.post(`/loans/${small.id}/rate`, { effectiveOn: '2025-06-01', annualRate: '5', version: paid.version })).body.error.reason).toBe('MODULE_STATE_INVALID');
    const report = await c.ok(c.get('/loans/interest?fyStart=2025-04-01'));
    expect(report.totalInterest).toBe('4176.67');
    expect(report.rows.find((r: { name: string }) => r.name === 'SBI term loan')).toMatchObject({ opening: '0.00', borrowed: '500000.00', principalPaid: '6457.33', chargesPaid: '100.00', closing: '493542.67' });
    const next = await c.ok(c.get('/loans/interest?fyStart=2026-04-01'));
    expect(next.rows.map((r: { name: string; opening: string }) => [r.name, r.opening])).toEqual([['SBI term loan', '493542.67']]);
  });

  it('never posts a personal loan', async () => {
    const before = await c.sql(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1`, [c.id]);
    const mine = await c.ok(c.post('/loans', body({ name: 'Home loan', kind: 'personal' })));
    expect(mine.ledger).toBeNull();
    const paid = await c.ok(c.post(`/loans/${mine.id}/repayments`, pay({ version: mine.version, paidFromLedgerId: null })));
    expect(paid).toMatchObject({ paidCount: 1, outstanding: '493542.67' });
    expect(paid.repayments[0].voucherId).toBeNull();
    expect(await c.sql(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1`, [c.id])).toEqual(before);
  });

  it('lists what is due and searches', async () => {
    const s = await c.ok(c.get('/loans/summary'));
    expect(s.activeCount).toBe(2);
    expect(s.overdueCount).toBeGreaterThan(0);
    expect((await c.ok(c.get('/loans?search=home'))).total).toBe(1);
    expect((await c.ok(c.get('/loans?status=closed'))).data[0].name).toBe('Short loan');
  });
});
