import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
/**
 * T-0301 AC 10 — pagination/sort/status/search on `ledger-groups` and
 * `parties` (the pattern is identical across all eight resources — same
 * `masterListQuery` base, same `parseSort` whitelist mechanism, same
 * `status=active|inactive|all` filter — so two representative resources
 * cover it, per the ticket's own "use judgement" allowance), plus the
 * uniqueness rules from the ticket's "Uniqueness tests" section: duplicate
 * name differing only in case, a name freed by deactivation still taken
 * (the unique index has no `WHERE status = 'active'` clause — migration
 * `0006` — so deactivation never frees a name), and reactivation
 * consequently never colliding with a name "freed" in the meantime, plus
 * the separate reactivation constraint that a row's parent/linked row must
 * itself be active.
 */
let app;
let demo;
let token;
const TAG = `pg-${Date.now()}`;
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
function create(resource, body) {
    return request(app.server)
        .post(`/api/v1/masters/${resource}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId)
        .send(body);
}
function list(resource, query) {
    return request(app.server)
        .get(`/api/v1/masters/${resource}`)
        .query(query)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId);
}
function setStatus(resource, id, status) {
    return request(app.server)
        .patch(`/api/v1/masters/${resource}/${id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId)
        .send({ status });
}
describe.each([
    ['ledger-groups', () => `${TAG} Group`, (n) => ({ name: n, nature: 'asset' })],
    ['parties', () => `${TAG} Party`, (n) => ({ name: n, partyType: 'customer', stateCode: '27' })],
])('T-0301 AC 10 — pagination on %s', (resource, prefix, bodyFor) => {
    // Fixture creation lives HERE — scoped to this one resource's own
    // describe.each iteration — rather than in the file-level beforeAll above.
    // A `beforeAll` throw aborts every test in the SAME describe block but
    // does not reach sibling describe blocks, so a transient failure creating
    // `ledger-groups`' 5 tagged rows now only takes down `ledger-groups`'
    // own 4 pagination tests, never `parties`' 4, and never the status-filter/
    // uniqueness/reactivation blocks below (which already create their own
    // fixtures independently, per-test or per-their-own-local-beforeAll).
    // Previously all 10 creates lived in one shared top-level beforeAll, so
    // one flaky POST skipped all 16 tests in this file.
    beforeAll(async () => {
        for (let i = 0; i < 5; i += 1) {
            const res = await create(resource, bodyFor(`${prefix()} ${i}`));
            expect(res.status).toBe(201);
        }
    }, 30_000);
    it('page boundaries and total/totalPages arithmetic', async () => {
        const page1 = await list(resource, { page: 1, pageSize: 2, search: prefix() });
        expect(page1.status).toBe(200);
        expect(page1.body.total).toBe(5);
        expect(page1.body.totalPages).toBe(3);
        expect(page1.body.data).toHaveLength(2);
        const page3 = await list(resource, { page: 3, pageSize: 2, search: prefix() });
        expect(page3.status).toBe(200);
        expect(page3.body.data).toHaveLength(1);
        expect(page3.body.total).toBe(5);
        const ids1 = page1.body.data.map((r) => r.id);
        const ids3 = page3.body.data.map((r) => r.id);
        expect(ids1.some((id) => ids3.includes(id))).toBe(false);
    });
    it('search narrows to an exact match', async () => {
        const res = await list(resource, { search: `${prefix()} 2` });
        expect(res.status).toBe(200);
        expect(res.body.total).toBe(1);
        expect(res.body.data[0].name).toBe(`${prefix()} 2`);
    });
    it('an unlisted sort field is rejected 400 VALIDATION_FAILED', async () => {
        const res = await list(resource, { sort: 'notAField:asc' });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('a search matching nothing is 200 with an empty data array, not an error', async () => {
        const res = await list(resource, { search: 'no-such-row-should-ever-match-this-string' });
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.total).toBe(0);
        expect(res.body.totalPages).toBe(1);
    });
});
describe.each([
    ['ledger-groups', (n) => ({ name: n, nature: 'asset' })],
    ['parties', (n) => ({ name: n, partyType: 'customer', stateCode: '27' })],
])('T-0301 AC 10 — status filter on %s', (resource, bodyFor) => {
    let activeId;
    let inactiveId;
    // The search string below must be a contiguous, literal substring of both
    // fixture names (ILIKE substring match) — so the shared prefix goes
    // FIRST and "Active"/"Inactive" goes last, not sandwiched between the
    // prefix and the resource name.
    const searchPrefix = `${TAG} Status ${resource}`;
    beforeAll(async () => {
        const a = await create(resource, bodyFor(`${searchPrefix} Active`));
        expect(a.status, JSON.stringify(a.body)).toBe(201);
        activeId = a.body.id;
        const b = await create(resource, bodyFor(`${searchPrefix} Inactive`));
        expect(b.status, JSON.stringify(b.body)).toBe(201);
        inactiveId = b.body.id;
        const deactivated = await setStatus(resource, inactiveId, 'inactive');
        expect(deactivated.status).toBe(200);
    });
    it('default (no status param) returns only active rows', async () => {
        const res = await list(resource, { search: searchPrefix });
        const ids = res.body.data.map((r) => r.id);
        expect(ids).toContain(activeId);
        expect(ids).not.toContain(inactiveId);
    });
    it('status=inactive returns only the inactive row', async () => {
        const res = await list(resource, { search: searchPrefix, status: 'inactive' });
        const ids = res.body.data.map((r) => r.id);
        expect(ids).not.toContain(activeId);
        expect(ids).toContain(inactiveId);
    });
    it('status=all returns both', async () => {
        const res = await list(resource, { search: searchPrefix, status: 'all' });
        const ids = res.body.data.map((r) => r.id);
        expect(ids).toContain(activeId);
        expect(ids).toContain(inactiveId);
    });
});
describe.each([
    ['ledger-groups', (n) => ({ name: n, nature: 'asset' })],
    ['parties', (n) => ({ name: n, partyType: 'customer', stateCode: '27' })],
])('T-0301 — uniqueness on %s', (resource, bodyFor) => {
    it('a duplicate name differing only in case is 409 CONFLICT', async () => {
        const name = `${TAG} Case ${resource}`;
        const first = await create(resource, bodyFor(name));
        expect(first.status).toBe(201);
        const dup = await create(resource, bodyFor(name.toUpperCase()));
        expect(dup.status).toBe(409);
        expect(dup.body.error.code).toBe('CONFLICT');
    });
    it('a name freed by deactivation is still taken — uniqueness ignores status', async () => {
        const name = `${TAG} Deactivated Still Taken ${resource}`;
        const original = await create(resource, bodyFor(name));
        expect(original.status).toBe(201);
        const deactivated = await setStatus(resource, original.body.id, 'inactive');
        expect(deactivated.status).toBe(200);
        const attempt = await create(resource, bodyFor(name));
        expect(attempt.status, 'the name must still be taken by the now-INACTIVE original row').toBe(409);
        expect(attempt.body.error.code).toBe('CONFLICT');
        // Consequence, stated explicitly by the ticket: because the name was
        // never actually freed, reactivating the ORIGINAL row can never collide
        // with a name "created in the meantime" — nobody else could ever have
        // taken it.
        const reactivated = await setStatus(resource, original.body.id, 'active');
        expect(reactivated.status, JSON.stringify(reactivated.body)).toBe(200);
        expect(reactivated.body.status).toBe('active');
    });
});
describe('T-0301 — reactivation additionally requires the row\'s parent to be active (ledger-groups)', () => {
    it('reactivating a child group whose parent is inactive is 409 CONFLICT', async () => {
        const parent = await create('ledger-groups', { name: `${TAG} Reactivation Parent`, nature: 'asset' });
        expect(parent.status).toBe(201);
        const child = await create('ledger-groups', { name: `${TAG} Reactivation Child`, nature: 'asset', parentId: parent.body.id });
        expect(child.status).toBe(201);
        const deactivateChild = await setStatus('ledger-groups', child.body.id, 'inactive');
        expect(deactivateChild.status).toBe(200);
        const deactivateParent = await setStatus('ledger-groups', parent.body.id, 'inactive');
        expect(deactivateParent.status).toBe(200);
        const reactivateChild = await setStatus('ledger-groups', child.body.id, 'active');
        expect(reactivateChild.status).toBe(409);
        expect(reactivateChild.body.error.code).toBe('CONFLICT');
        // Positive control: reactivate the parent first, then the child succeeds.
        const reactivateParent = await setStatus('ledger-groups', parent.body.id, 'active');
        expect(reactivateParent.status).toBe(200);
        const reactivateChildAgain = await setStatus('ledger-groups', child.body.id, 'active');
        expect(reactivateChildAgain.status, JSON.stringify(reactivateChildAgain.body)).toBe(200);
    });
});
//# sourceMappingURL=masters-t0301-pagination.test.js.map