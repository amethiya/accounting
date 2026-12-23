// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';

/** T-5301: approval levels on the review engine. Company A is reviewed by its accounting firm, company D by its own owner. */
describe('approval rules', () => {
  let api: LiveApi;
  let A = '';
  let D = '';
  let role: Record<string, string> = {};
  let ledgers: [string, string] = ['', ''];

  const rule = (over: object = {}) => ({
    name: 'Large entries', route: 'practice', documentType: 'manual_voucher', minAmount: '100000.00', maxAmount: null, isActive: true,
    roleIds: [role['ca-manager'], role['ca-owner']], ...over,
  });
  const voucher = (amount: string, post = false) => ({
    type: 'journal', date: '2026-12-10', narration: 'approval rules test', post,
    lines: [
      { ledgerId: ledgers[0], debit: amount, credit: '0.00' },
      { ledgerId: ledgers[1], debit: '0.00', credit: amount },
    ],
  });
  const addRule = async (over: object = {}) => {
    const res = await api.call('ca-owner', A, 'post', '/settings/approval-rules', rule(over));
    expect(res.status).toBe(201);
    return res.body.rules[0] as { id: string; version: number };
  };
  async function submitted(amount: string) {
    const draft = await api.call('accountant-manager', A, 'post', '/accounting/vouchers', voucher(amount));
    expect(draft.status).toBe(201);
    const doc = draft.body.voucher ?? draft.body;
    const res = await api.call('accountant-manager', A, 'post', '/review/submissions', { documentType: 'manual_voucher', documentId: doc.id, documentVersion: doc.version });
    expect(res.status).toBeLessThan(300);
    return res.body.item;
  }
  const approve = (user: string, item: { id: string }, expectedVersion: number) =>
    api.call(user, A, 'post', `/review/items/${item.id}/approve`, { expectedVersion, confirmed: true });

  beforeAll(async () => {
    api = await startLiveApi();
    A = await api.companyId('Demo Company A');
    D = await api.companyId('Demo Company D');
    const list = await api.call('ca-owner', A, 'get', '/settings/approval-rules');
    role = Object.fromEntries(list.body.roleOptions.map((r: { slug: string; id: string }) => [r.slug, r.id]));
    const found = await api.call('accountant-manager', A, 'get', '/masters/ledgers?pageSize=100');
    const byName = (name: string) => found.body.data.find((l: { name: string }) => l.name === name).id as string;
    ledgers = [byName('Audit Fees'), byName('Bank Charges')];
  });
  beforeEach(async () => {
    await api.sql('DELETE FROM approval_rules WHERE company_id = ANY($1::uuid[])', [[A, D]]);
  });
  afterAll(async () => {
    if (!api) return;
    await api.sql('DELETE FROM approval_rules WHERE company_id = ANY($1::uuid[])', [[A, D]]);
    await api.close();
  });

  it('offers only roles that can approve', () => {
    expect(Object.keys(role).sort()).toEqual(['accountant-manager', 'business-owner', 'ca-manager', 'ca-owner']);
  });

  it.each([
    ['an upper amount not above the lower one', { maxAmount: '100000.00' }, 'APPROVAL_RULE_BAND_INVALID'],
    ['a document type that is never reviewed', { documentType: 'statement_batch' }, 'APPROVAL_RULE_TYPE_INVALID'],
  ])('refuses %s', async (_what, over, reason) => {
    expect((await api.call('ca-owner', A, 'post', '/settings/approval-rules', rule(over))).reason).toBe(reason);
  });

  it('refuses a role from the other side', async () => {
    expect((await api.call('ca-owner', A, 'post', '/settings/approval-rules', rule({ roleIds: [role['business-owner']] }))).reason).toBe('APPROVAL_RULE_ROLE_INVALID');
  });

  it('needs settings.edit to add a rule', async () => {
    expect((await api.call('accountant-manager', A, 'post', '/settings/approval-rules', rule())).status).toBe(403);
  });

  it('refuses an update from an old version, and never shows another company the rule', async () => {
    const r = await addRule();
    const put = (expectedVersion: number) => api.call('ca-owner', A, 'put', `/settings/approval-rules/${r.id}`, { ...rule({ name: 'Renamed' }), expectedVersion });
    expect((await put(1)).body.rules[0]).toMatchObject({ name: 'Renamed', version: 2 });
    expect((await put(1)).reason).toBe('APPROVAL_RULE_VERSION_CONFLICT');
    expect((await api.call('d-owner', D, 'delete', `/settings/approval-rules/${r.id}`)).reason).toBe('APPROVAL_RULE_NOT_FOUND');
    expect((await api.call('d-owner', D, 'get', '/settings/approval-rules')).body.rules).toEqual([]);
  });

  it('posts only after the last approval, each by a different person', async () => {
    await addRule();
    const item = await submitted('100000.00');
    expect(item.approval).toMatchObject({ done: 0, total: 2 });
    expect((await approve('accountant-manager', item, 1)).status).toBe(403);

    const first = await approve('ca-manager', item, 1);
    expect(first.body).toMatchObject({ voucher: null, item: { state: 'submitted', approval: { done: 1 } } });
    expect((await approve('ca-manager', item, 2)).reason).toBe('APPROVAL_ALREADY_GIVEN');

    const last = await approve('ca-owner', item, 2);
    expect(last.body.item).toMatchObject({ state: 'posted', approval: { done: 2 } });
    expect(last.body.voucher.number).toBeTruthy();
    const events = await api.call('ca-owner', A, 'get', `/review/items/${item.id}/events`);
    expect(events.body.map((e: { kind: string }) => e.kind)).toEqual(expect.arrayContaining(['level_approved', 'approved']));
  });

  it('does not let the owner use up the level that names them', async () => {
    await addRule();
    expect((await approve('ca-owner', await submitted('100000.00'), 1)).reason).toBe('APPROVAL_LEVEL_ROLE_REQUIRED');
  });

  it('includes the lower amount and excludes the upper one', async () => {
    await addRule({ minAmount: '1000.00', maxAmount: '2000.00' });
    expect((await submitted('999.99')).approval).toBeNull();
    expect((await submitted('1000.00')).approval).toMatchObject({ total: 2 });
    expect((await submitted('1999.99')).approval).toMatchObject({ total: 2 });
    expect((await submitted('2000.00')).approval).toBeNull();
  });

  it('prefers the exact document type over a rule for all documents', async () => {
    await addRule({ name: 'All', documentType: null, minAmount: '5000.00', roleIds: [role['ca-owner']] });
    await addRule({ name: 'Journals', minAmount: '0.00' });
    expect((await submitted('6000.00')).approval.ruleName).toBe('Journals');
  });

  it('keeps the levels a waiting document was submitted with when the rule goes', async () => {
    const r = await addRule();
    const item = await submitted('100000.00');
    await api.call('ca-owner', A, 'delete', `/settings/approval-rules/${r.id}`);
    expect((await approve('ca-manager', item, 1)).body.item).toMatchObject({ state: 'submitted', approval: { done: 1, total: 2 } });
  });

  it('starts again after a return', async () => {
    await addRule();
    const item = await submitted('100000.00');
    await approve('ca-manager', item, 1);
    expect((await api.call('ca-owner', A, 'post', `/review/items/${item.id}/reject`, { expectedVersion: 2, comment: 'Fix it' })).status).toBe(200);
    const doc = (await api.call('accountant-manager', A, 'get', `/accounting/vouchers/${item.documentId}`)).body;
    const again = await api.call('accountant-manager', A, 'post', '/review/submissions', {
      documentType: 'manual_voucher', documentId: item.documentId, documentVersion: (doc.voucher ?? doc).version,
    });
    expect(again.body.item.approval).toMatchObject({ done: 0, total: 2 });
  });

  it('blocks direct posting inside the band only', async () => {
    await addRule();
    expect((await api.call('ca-manager', A, 'post', '/accounting/vouchers', voucher('100000.00', true))).reason).toBe('APPROVAL_RULE_REQUIRES_REVIEW');
    expect((await api.call('ca-manager', A, 'post', '/accounting/vouchers', voucher('99999.99', true))).status).toBe(201);
  });
});
