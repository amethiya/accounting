import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enumerateRoutes } from './helpers/t0207-route-matrix.js';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
/**
 * T-0301 AC 8/9 — "why there is no DELETE verb anywhere in this module":
 *
 *   - No masters resource has a DELETE route.
 *   - `PATCH /:id/status` requires `masters.delete`, not `masters.edit`; a
 *     Data-Entry Operator (holds `edit`, not `delete`) is denied on the
 *     status route and cannot smuggle `status` through the general
 *     `PATCH /:id` — that field is simply absent from every `update<R>Body`
 *     schema, and every one of those schemas is `.strict()`, so sending it
 *     is a real `400 VALIDATION_FAILED`, not a silent no-op.
 *   - The four live in-use `409 CONFLICT` guards, each with a positive
 *     control proving the block is REAL, targeted enforcement — not
 *     "deactivation always fails" — by clearing the blocking reference and
 *     retrying the exact same call.
 */
let app;
let demo;
let token;
const TAG = `deact-${Date.now()}`;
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
}, 30_000);
afterAll(async () => {
    await app.close();
});
function authed(method, path, asToken = token) {
    return request(app.server)[method](path).set('Authorization', `Bearer ${asToken}`).set('X-Company-Id', demo.companyAId);
}
async function setStatus(resource, id, status, asToken = token) {
    return authed('patch', `/api/v1/masters/${resource}/${id}/status`, asToken).send({ status });
}
describe('T-0301 AC 8 — no DELETE route anywhere in the masters module', () => {
    it('zero routes under /api/v1/masters use the DELETE method', async () => {
        const { buildApp } = await import('../../src/app.js');
        const probeApp = buildApp();
        const routes = enumerateRoutes(probeApp);
        await probeApp.ready();
        await probeApp.close();
        const masterRoutes = routes.filter((r) => r.url.startsWith('/api/v1/masters'));
        expect(masterRoutes.length).toBeGreaterThan(0);
        expect(masterRoutes.some((r) => r.method === 'DELETE')).toBe(false);
    });
});
describe('T-0301 AC 8 — the status route requires masters.delete, not masters.edit; status cannot be smuggled through PATCH /:id', () => {
    it('Data-Entry Operator (holds edit, not delete) is 403 on PATCH /:id/status', async () => {
        const created = await authed('post', '/api/v1/masters/ledger-groups').send({ name: `${TAG} DEO Status Probe`, nature: 'asset' });
        expect(created.status).toBe(201);
        const deoToken = await loginAs(app, 'data-entry-operator');
        const res = await setStatus('ledger-groups', created.body.id, 'inactive', deoToken);
        expect(res.status).toBe(403);
    });
    it('Data-Entry Operator CAN use the general PATCH /:id (holds edit) — proving the 403 above is about the status route specifically, not the role generally', async () => {
        const created = await authed('post', '/api/v1/masters/ledger-groups').send({ name: `${TAG} DEO Edit Probe`, nature: 'asset' });
        expect(created.status).toBe(201);
        const deoToken = await loginAs(app, 'data-entry-operator');
        const res = await authed('patch', `/api/v1/masters/ledger-groups/${created.body.id}`, deoToken).send({ name: `${TAG} DEO Edit Probe Renamed` });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.name).toBe(`${TAG} DEO Edit Probe Renamed`);
    });
    it('sending status through the general PATCH /:id is rejected with 400, never applied (Zod schema has no status field and is .strict())', async () => {
        const created = await authed('post', '/api/v1/masters/ledger-groups').send({ name: `${TAG} Status Smuggle Probe`, nature: 'asset' });
        expect(created.status).toBe(201);
        expect(created.body.status).toBe('active');
        const res = await authed('patch', `/api/v1/masters/ledger-groups/${created.body.id}`).send({ name: `${TAG} Status Smuggle Probe Renamed`, status: 'inactive' });
        // `status` is not a recognised field on `updateLedgerGroupBody`, and the
        // schema is `.strict()`, so the whole request is rejected before the
        // service ever sees it — the name is not renamed either.
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        const unchanged = await authed('get', `/api/v1/masters/ledger-groups/${created.body.id}`);
        expect(unchanged.status).toBe(200);
        expect(unchanged.body.name).toBe(`${TAG} Status Smuggle Probe`);
        expect(unchanged.body.status).toBe('active');
    });
});
describe('T-0301 AC 9 — in-use 409 guards, each with a positive control', () => {
    it('a system ledger group cannot be deactivated (structural); a non-system group with nothing referencing it CAN (positive control)', async () => {
        const systemGroups = await authed('get', '/api/v1/masters/ledger-groups').query({ search: 'Reserves & Surplus', status: 'all' });
        expect(systemGroups.status).toBe(200);
        const systemGroupId = systemGroups.body.data.find((g) => g.name === 'Reserves & Surplus')?.id;
        expect(systemGroupId, 'system "Reserves & Surplus" group not found — has masters been provisioned?').toBeTruthy();
        const blockedRes = await setStatus('ledger-groups', systemGroupId, 'inactive');
        expect(blockedRes.status).toBe(409);
        expect(blockedRes.body.error.code).toBe('CONFLICT');
        const freshGroup = await authed('post', '/api/v1/masters/ledger-groups').send({ name: `${TAG} Non-System Deactivatable`, nature: 'asset' });
        expect(freshGroup.status).toBe(201);
        const positiveControl = await setStatus('ledger-groups', freshGroup.body.id, 'inactive');
        expect(positiveControl.status, JSON.stringify(positiveControl.body)).toBe(200);
        expect(positiveControl.body.status).toBe('inactive');
    });
    it('a ledger group with an active ledger under it cannot be deactivated; deactivating the ledger first clears the block (positive control)', async () => {
        const group = await authed('post', '/api/v1/masters/ledger-groups').send({ name: `${TAG} Group With Ledger`, nature: 'asset' });
        expect(group.status).toBe(201);
        const ledger = await authed('post', '/api/v1/masters/ledgers').send({ name: `${TAG} Ledger In Group`, groupId: group.body.id });
        expect(ledger.status).toBe(201);
        const blocked = await setStatus('ledger-groups', group.body.id, 'inactive');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('CONFLICT');
        const clearLedger = await setStatus('ledgers', ledger.body.id, 'inactive');
        expect(clearLedger.status).toBe(200);
        const positiveControl = await setStatus('ledger-groups', group.body.id, 'inactive');
        expect(positiveControl.status, JSON.stringify(positiveControl.body)).toBe(200);
    });
    it('a ledger that is an active party\'s control ledger cannot be deactivated; deactivating the party first clears the block (positive control)', async () => {
        const party = await authed('post', '/api/v1/masters/parties').send({ name: `${TAG} Party With Ledger`, partyType: 'customer', stateCode: '27' });
        expect(party.status).toBe(201);
        const ledgerId = party.body.ledgerId;
        expect(ledgerId).toBeTruthy();
        const blocked = await setStatus('ledgers', ledgerId, 'inactive');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('CONFLICT');
        const clearParty = await setStatus('parties', party.body.id, 'inactive');
        expect(clearParty.status).toBe(200);
        const positiveControl = await setStatus('ledgers', ledgerId, 'inactive');
        expect(positiveControl.status, JSON.stringify(positiveControl.body)).toBe(200);
    });
    it('a tax rate referenced by an active item cannot be deactivated; deactivating the item first clears the block (positive control)', async () => {
        const taxRate = await authed('post', '/api/v1/masters/tax-rates').send({ name: `${TAG} Tax Rate`, rate: '18' });
        expect(taxRate.status).toBe(201);
        const item = await authed('post', '/api/v1/masters/items').send({
            name: `${TAG} Item With Tax Rate`,
            unit: 'PCS',
            hsnCode: '1234',
            taxRateId: taxRate.body.id,
        });
        expect(item.status).toBe(201);
        const blocked = await setStatus('tax-rates', taxRate.body.id, 'inactive');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('CONFLICT');
        const clearItem = await setStatus('items', item.body.id, 'inactive');
        expect(clearItem.status).toBe(200);
        const positiveControl = await setStatus('tax-rates', taxRate.body.id, 'inactive');
        expect(positiveControl.status, JSON.stringify(positiveControl.body)).toBe(200);
    });
    // AC 9's final clause: "deactivating a system expense category succeeds"
    // — the one deliberate asymmetry in the module. Every OTHER `is_system`
    // row this describe block touches is structural (a ledger group) and is
    // blocked; a seeded expense category is not structural (ticket, Seed 4:
    // "editable and deactivatable per company from day one... A company that
    // does not pay rent deactivates 'Rent'; it does not delete it") and must
    // succeed. Uses the seeded system 'Rent' category rather than a
    // freshly-created one, because `is_system` is never client-settable — it
    // is only ever true on a provisioning-seeded row. Reactivates it again at
    // the end (self-healing if an earlier run left it inactive too) so this
    // test can run against the shared dev DB indefinitely without slowly
    // exhausting the seed's active system categories.
    it('a system expense category CAN be deactivated (AC 9\'s final clause — the deliberate asymmetry with system ledger groups, which are blocked above)', async () => {
        const categories = await authed('get', '/api/v1/masters/expense-categories').query({ search: 'Rent', status: 'all' });
        expect(categories.status).toBe(200);
        const rent = categories.body.data.find((c) => c.name === 'Rent');
        expect(rent, 'seeded system "Rent" expense category not found — has masters been provisioned?').toBeTruthy();
        expect(rent.isSystem, '"Rent" must be a seeded system row for this to be a real test of the asymmetry').toBe(true);
        if (rent.status !== 'active') {
            // A previous run of this very test left it inactive — restore first
            // so the deactivation assertion below is a real transition, not a
            // no-op re-send of the same status.
            const precondition = await setStatus('expense-categories', rent.id, 'active');
            expect(precondition.status, JSON.stringify(precondition.body)).toBe(200);
        }
        const deactivated = await setStatus('expense-categories', rent.id, 'inactive');
        expect(deactivated.status, JSON.stringify(deactivated.body)).toBe(200);
        expect(deactivated.body.status).toBe('inactive');
        // Restore the shared dev DB's seed data to how this test found it —
        // same "never leave shared state worse than you found it" discipline
        // applied elsewhere in this suite (e.g. the migration-reversibility
        // test's rollback-only transaction).
        const restored = await setStatus('expense-categories', rent.id, 'active');
        expect(restored.status, JSON.stringify(restored.body)).toBe(200);
        expect(restored.body.status).toBe('active');
    });
});
//# sourceMappingURL=masters-t0301-deactivation.test.js.map