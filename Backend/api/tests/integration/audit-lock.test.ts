import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness, TestCompany } from './helpers/specialist.js';

/** T-6506: what the auditor closes with a password stays closed for everyone, until the password opens it. */
let h: Harness;
const password = 'audit-2025';

beforeAll(async () => {
  h = await startHarness();
}, 60_000);
afterAll(async () => h.close());

const rentPaid = async (c: TestCompany, date: string, over: object = {}) =>
  c.post('/accounting/vouchers', {
    type: 'journal', date, post: true, narration: 'Rent',
    lines: [{ ledgerId: await c.ledgerId('Rent'), debit: '900.00', credit: '0' }, { ledgerId: await c.ledgerId('Cash'), debit: '0', credit: '900.00' }],
    ...over,
  });
const reason = (res: { body: unknown }): string => JSON.stringify(res.body);
const lock = (c: TestCompany, body: object) => c.ok(c.post('/accounting/audit-lock/locks', { password, ...body }));
const withPassword = async (): Promise<TestCompany> => {
  const c = await h.company([]);
  await c.ok(c.put('/accounting/audit-lock/password', { next: password }));
  return c;
};

describe('the audit password', () => {
  it('is needed before anything can be locked, and to change it', async () => {
    const c = await h.company([]);
    expect(await c.ok(c.get('/accounting/audit-lock'))).toMatchObject({ password: null, locks: [] });
    expect(reason(await c.post('/accounting/audit-lock/locks', { kind: 'date', throughDate: '2025-05-31', password }))).toContain('ACCOUNTING_AUDIT_PASSWORD_MISSING');
    const set = await c.ok(c.put('/accounting/audit-lock/password', { next: password }));
    expect(set.password.setBy.name).toBeTruthy();
    expect(JSON.stringify(set)).not.toContain('argon');
    expect(reason(await c.put('/accounting/audit-lock/password', { next: 'another-one' }))).toContain('ACCOUNTING_AUDIT_PASSWORD_WRONG');
    await c.ok(c.put('/accounting/audit-lock/password', { current: password, next: 'another-one' }));
    expect(reason(await c.post('/accounting/audit-lock/locks', { kind: 'date', throughDate: '2025-05-31', password }))).toContain('ACCOUNTING_AUDIT_PASSWORD_WRONG');
  });

  it('cannot be guessed: five wrong tries stop even the right one for a while', async () => {
    const c = await withPassword();
    const tries = [];
    for (let i = 0; i < 5; i += 1) tries.push(reason(await c.post('/accounting/audit-lock/locks', { kind: 'date', throughDate: '2025-05-31', password: `wrong-${i}` })));
    expect(tries.every((t) => t.includes('ACCOUNTING_AUDIT_PASSWORD_WRONG'))).toBe(true);
    const next = await c.post('/accounting/audit-lock/locks', { kind: 'date', throughDate: '2025-05-31', password });
    expect(next.status).toBe(429);
    expect(reason(next)).toContain('ACCOUNTING_AUDIT_PASSWORD_BLOCKED');
  });

  it('cannot be removed by the company itself', async () => {
    const owner = await h.as('business-owner');
    expect((await owner.get('/accounting/audit-lock')).body.canReset).toBe(false);
    expect((await owner.del('/accounting/audit-lock/password')).status).toBe(403);
    // Support can, and what is locked stays locked.
    const c = await withPassword();
    await lock(c, { kind: 'date', throughDate: '2025-05-31' });
    expect(await c.ok(c.delete('/accounting/audit-lock/password'))).toMatchObject({ password: null, locks: [{ kind: 'date' }] });
  });
});

describe('audited books', () => {
  it('refuse entries up to the day, whatever the period lock says, and open with the password', async () => {
    const c = await withPassword();
    const before = await c.ok(rentPaid(c, '2025-05-20'));
    expect(before).toMatchObject({ audited: false, editable: true });
    const view = await lock(c, { kind: 'date', throughDate: '2025-05-31', note: 'Audit of May' });
    expect(view.locks).toMatchObject([{ kind: 'date', throughDate: '2025-05-31', note: 'Audit of May' }]);

    const refused = await rentPaid(c, '2025-05-31');
    expect(refused.status).toBe(409);
    expect(reason(refused)).toContain('ACCOUNTING_AUDIT_LOCKED');
    await c.ok(rentPaid(c, '2025-06-01'));
    const voucher = await c.ok(c.get(`/accounting/vouchers/${before.id}`));
    expect(voucher).toMatchObject({ audited: true, editable: false });
    expect(reason(await c.post(`/accounting/vouchers/${before.id}/void`, { expectedVersion: voucher.version, reason: 'Try' }))).toContain('ACCOUNTING_AUDIT_LOCKED');

    // The period lock is a separate thing: removing it does not open what is audited.
    expect((await c.ok(c.get('/accounting/settings'))).lockedThrough).toBeNull();
    const id = view.locks[0].id;
    expect(reason(await c.post(`/accounting/audit-lock/locks/${id}/release`, { password: 'nope' }))).toContain('ACCOUNTING_AUDIT_PASSWORD_WRONG');
    expect((await c.ok(c.post(`/accounting/audit-lock/locks/${id}/release`, { password }))).locks).toEqual([]);
    await c.ok(rentPaid(c, '2025-05-31'));
  });

  it('move to another day when locked again', async () => {
    const c = await withPassword();
    await lock(c, { kind: 'date', throughDate: '2025-05-31' });
    expect((await lock(c, { kind: 'date', throughDate: '2025-06-30' })).locks).toMatchObject([{ throughDate: '2025-06-30' }]);
    expect((await rentPaid(c, '2025-06-15')).status).toBe(409);
  });
});

describe('one audited ledger or voucher', () => {
  it('a ledger refuses entries up to its day, others go on', async () => {
    const c = await withPassword();
    const old = await c.ok(rentPaid(c, '2025-05-20'));
    await lock(c, { kind: 'ledger', ledgerId: await c.ledgerId('Rent'), throughDate: '2025-05-31' });
    const refused = await rentPaid(c, '2025-05-25');
    expect(refused.status).toBe(409);
    expect(reason(refused)).toContain('ACCOUNTING_AUDIT_LOCKED_LEDGER');
    expect(reason(refused)).toContain('Rent');
    await c.ok(rentPaid(c, '2025-06-02'));
    await c.ok(rentPaid(c, '2025-05-25', { lines: [{ ledgerId: await c.ledgerId('Salaries & Wages'), debit: '10.00', credit: '0' }, { ledgerId: await c.ledgerId('Cash'), debit: '0', credit: '10.00' }] }));
    const v = await c.ok(c.get(`/accounting/vouchers/${old.id}`));
    expect(v.audited).toBe(true);
    expect(reason(await c.post(`/accounting/vouchers/${old.id}/void`, { expectedVersion: v.version, reason: 'Try' }))).toContain('ACCOUNTING_AUDIT_LOCKED_LEDGER');
  });

  it('a voucher cannot be changed or voided, and only a posted one can be locked', async () => {
    const c = await withPassword();
    const v = await c.ok(rentPaid(c, '2025-05-20'));
    const draft = await c.ok(rentPaid(c, '2025-05-20', { post: false }));
    expect(reason(await c.post('/accounting/audit-lock/locks', { kind: 'voucher', voucherId: draft.id, password }))).toContain('ACCOUNTING_AUDIT_VOUCHER_NOT_POSTED');
    expect((await lock(c, { kind: 'voucher', voucherId: v.id })).locks).toMatchObject([{ kind: 'voucher', voucher: { number: v.number } }]);
    expect(reason(await c.post(`/accounting/vouchers/${v.id}/void`, { expectedVersion: v.version, reason: 'Try' }))).toContain('ACCOUNTING_AUDIT_LOCKED_VOUCHER');
    await c.ok(rentPaid(c, '2025-05-20'));
  });

  it('is not shared with another company', async () => {
    const [a, b] = [await withPassword(), await withPassword()];
    const v = await a.ok(rentPaid(a, '2025-05-20'));
    expect((await b.post('/accounting/audit-lock/locks', { kind: 'voucher', voucherId: v.id, password })).status).toBe(404);
    const view = await lock(a, { kind: 'voucher', voucherId: v.id });
    expect((await b.post(`/accounting/audit-lock/locks/${view.locks[0].id}/release`, { password })).status).toBe(404);
  });
});
