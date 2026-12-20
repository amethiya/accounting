import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
/**
 * T-0311/WP-A/D6 — uniqueness `409 CONFLICT` responses carry `fields`
 * naming the colliding field(s) (e.g. `{ name: ['already exists'] }`), so
 * the UI can mark the right form control instead of a top-of-form banner
 * for every 409. Additive only: every T-0301 status/body/message assertion
 * this ticket doesn't touch is covered by the existing T-0301 suite, run
 * unchanged alongside this file.
 *
 * Covers the ticket's field table exactly:
 *   ledger-groups, ledgers, parties, items, tax-rates, expense-categories -> name
 *   ledgers and items with a duplicate code                               -> code
 *   bank-accounts                                                         -> accountNumber, ifsc
 *   hsn-codes                                                             -> code
 * plus the negative control: an in-use 409 still carries no `fields`.
 */
let app;
let demo;
let token;
let groupId;
const TAG = `d6-${Date.now()}`;
beforeAll(async () => {
    const pg = await import('pg');
    const adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    demo = await loadDemoIds(adminClient);
    await adminClient.end();
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
    token = await loginAs(app, 'super-admin');
    // A fresh ledger group to hang this file's ledgers off — the T-0301 money
    // suite uses the same pattern rather than resolving a provisioned system
    // group's id.
    const group = await request(app.server)
        .post('/api/v1/masters/ledger-groups')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId)
        .send({ name: `${TAG} Group`, nature: 'asset' });
    if (group.status !== 201)
        throw new Error(`failed to create fixture ledger group: ${group.status} ${JSON.stringify(group.body)}`);
    groupId = group.body.id;
}, 30_000);
afterAll(async () => {
    await app.close();
});
function post(path, body) {
    return request(app.server).post(path).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
}
function patch(path, body) {
    return request(app.server).patch(path).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
}
describe('T-0311 D6 — duplicate name -> 409 CONFLICT with fields: { name: [...] }', () => {
    it('ledger-groups', async () => {
        const name = `${TAG} LG Name`;
        const first = await post('/api/v1/masters/ledger-groups', { name, nature: 'asset' });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/ledger-groups', { name, nature: 'asset' });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.code).toBe('CONFLICT');
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
    it('ledgers', async () => {
        const name = `${TAG} Ledger Name`;
        const first = await post('/api/v1/masters/ledgers', { name, groupId });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/ledgers', { name, groupId });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
    it('parties', async () => {
        const name = `${TAG} Party Name`;
        const first = await post('/api/v1/masters/parties', { name, partyType: 'customer', stateCode: '27' });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/parties', { name, partyType: 'customer', stateCode: '27' });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
    it('items', async () => {
        const name = `${TAG} Item Name`;
        const first = await post('/api/v1/masters/items', { name, unit: 'PCS', itemType: 'service' });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/items', { name, unit: 'PCS', itemType: 'service' });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
    it('tax-rates', async () => {
        const name = `${TAG} Tax Rate Name`;
        const first = await post('/api/v1/masters/tax-rates', { name, rate: '18.0000' });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/tax-rates', { name, rate: '18.0000' });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
    it('expense-categories', async () => {
        const name = `${TAG} Expense Category Name`;
        const first = await post('/api/v1/masters/expense-categories', { name });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/expense-categories', { name });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ name: ['already exists'] });
    });
});
describe('T-0311 D6 — duplicate code -> 409 CONFLICT with fields: { code: [...] } (ledgers, items)', () => {
    it('ledgers: same code, different name', async () => {
        const code = `${TAG}-LCODE`;
        const first = await post('/api/v1/masters/ledgers', { name: `${TAG} Ledger Code A`, groupId, code });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/ledgers', { name: `${TAG} Ledger Code B`, groupId, code });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ code: ['already exists'] });
    });
    it('items: same code, different name', async () => {
        const code = `${TAG}-ICODE`;
        const first = await post('/api/v1/masters/items', { name: `${TAG} Item Code A`, unit: 'PCS', itemType: 'service', code });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/items', { name: `${TAG} Item Code B`, unit: 'PCS', itemType: 'service', code });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ code: ['already exists'] });
    });
});
describe('T-0311 D6 — bank-accounts duplicate (accountNumber, ifsc) -> 409 with fields: { accountNumber: [...], ifsc: [...] }', () => {
    it('same account number and IFSC together', async () => {
        const accountNumber = `${TAG}-ACCT`;
        const ifsc = 'HDFC0001234';
        const first = await post('/api/v1/masters/bank-accounts', { name: `${TAG} Bank A`, accountNumber, ifsc });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/bank-accounts', { name: `${TAG} Bank B`, accountNumber, ifsc });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ accountNumber: ['already exists'], ifsc: ['already exists'] });
    });
});
describe('T-0311 D6 — hsn-codes duplicate code -> 409 with fields: { code: [...] }', () => {
    it('same code, any kind', async () => {
        // `hsn_codes` is unique on `(company_id, code)` regardless of `kind` — see
        // the T-0301 validation suite's own doc comment on this same fact.
        const code = `${Date.now()}1`.slice(-6);
        const first = await post('/api/v1/masters/hsn-codes', { code, kind: 'sac', description: `${TAG} first` });
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const dup = await post('/api/v1/masters/hsn-codes', { code, kind: 'sac', description: `${TAG} second` });
        expect(dup.status, JSON.stringify(dup.body)).toBe(409);
        expect(dup.body.error.fields).toEqual({ code: ['already exists'] });
    });
});
describe('T-0311 D6 — PATCH (update) duplicate name also carries fields', () => {
    it('renaming a tax rate onto an existing name is 409 with fields: { name: [...] }', async () => {
        const takenName = `${TAG} Taken Tax Rate`;
        const taken = await post('/api/v1/masters/tax-rates', { name: takenName, rate: '5.0000' });
        expect(taken.status, JSON.stringify(taken.body)).toBe(201);
        const toRename = await post('/api/v1/masters/tax-rates', { name: `${TAG} To Rename`, rate: '5.0000' });
        expect(toRename.status, JSON.stringify(toRename.body)).toBe(201);
        const res = await patch(`/api/v1/masters/tax-rates/${toRename.body.id}`, { name: takenName });
        expect(res.status, JSON.stringify(res.body)).toBe(409);
        expect(res.body.error.fields).toEqual({ name: ['already exists'] });
    });
});
describe('T-0311 D6 — negative control: an in-use 409 still carries NO fields', () => {
    it('deactivating a tax rate referenced by an active item is 409 with no fields', async () => {
        const rate = await post('/api/v1/masters/tax-rates', { name: `${TAG} In-Use Rate`, rate: '12.0000' });
        expect(rate.status, JSON.stringify(rate.body)).toBe(201);
        const item = await post('/api/v1/masters/items', {
            name: `${TAG} In-Use Item`,
            unit: 'PCS',
            itemType: 'service',
            taxRateId: rate.body.id,
        });
        expect(item.status, JSON.stringify(item.body)).toBe(201);
        const deactivate = await patch(`/api/v1/masters/tax-rates/${rate.body.id}/status`, { status: 'inactive' });
        expect(deactivate.status, JSON.stringify(deactivate.body)).toBe(409);
        expect(deactivate.body.error.code).toBe('CONFLICT');
        expect(deactivate.body.error.fields).toBeUndefined();
    });
});
//# sourceMappingURL=masters-t0311-conflict-fields.test.js.map