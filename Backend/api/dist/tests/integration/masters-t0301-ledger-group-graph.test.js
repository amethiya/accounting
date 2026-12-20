import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
/**
 * T-0301 AC 13 / "Ledger-group graph tests" — direct cycle (A -> A via
 * self-reparenting), indirect cycle (A -> B -> C -> A), a cross-company
 * parent (surfaces as 404, RLS hides the row rather than a 403), nature
 * mismatch, and the 32-hop chain-depth cap.
 */
let app;
let demo;
let token;
let foreignCompanyId;
const TAG = `graph-${Date.now()}`;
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
    foreignCompanyId = demo.companyBId;
}, 30_000);
afterAll(async () => {
    await app.close();
});
async function createGroup(body) {
    return request(app.server)
        .post('/api/v1/masters/ledger-groups')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId)
        .send(body);
}
async function patchGroup(id, body) {
    return request(app.server)
        .patch(`/api/v1/masters/ledger-groups/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', demo.companyAId)
        .send(body);
}
describe('T-0301 — ledger-group cycle detection', () => {
    it('direct cycle: a group re-parented to itself is rejected 400 VALIDATION_FAILED', async () => {
        const created = await createGroup({ name: `${TAG} Self Parent`, nature: 'asset' });
        expect(created.status).toBe(201);
        const res = await patchGroup(created.body.id, { parentId: created.body.id });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('indirect cycle: A -> B -> C -> A (re-parenting A under its own descendant C) is rejected 400 VALIDATION_FAILED', async () => {
        const a = await createGroup({ name: `${TAG} Indirect A`, nature: 'asset' });
        expect(a.status).toBe(201);
        const b = await createGroup({ name: `${TAG} Indirect B`, nature: 'asset', parentId: a.body.id });
        expect(b.status).toBe(201);
        const c = await createGroup({ name: `${TAG} Indirect C`, nature: 'asset', parentId: b.body.id });
        expect(c.status).toBe(201);
        const res = await patchGroup(a.body.id, { parentId: c.body.id });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('cross-company parent: referencing a foreign company\'s group id as parentId surfaces as 404, not 403 (RLS hides the row)', async () => {
        const foreignGroup = await request(app.server)
            .get('/api/v1/masters/ledger-groups')
            .query({ status: 'all', pageSize: 1 })
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', foreignCompanyId);
        expect(foreignGroup.status).toBe(200);
        const foreignGroupId = foreignGroup.body.data[0].id;
        const res = await createGroup({ name: `${TAG} Cross Company Child`, nature: 'asset', parentId: foreignGroupId });
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });
    it('nature mismatch: a child whose nature differs from its parent\'s is rejected on create', async () => {
        const parent = await createGroup({ name: `${TAG} Nature Parent`, nature: 'asset' });
        expect(parent.status).toBe(201);
        const res = await createGroup({ name: `${TAG} Nature Mismatch Child`, nature: 'liability', parentId: parent.body.id });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('matching nature is accepted (positive control for the mismatch case above)', async () => {
        const parent = await createGroup({ name: `${TAG} Nature Match Parent`, nature: 'asset' });
        expect(parent.status).toBe(201);
        const res = await createGroup({ name: `${TAG} Nature Match Child`, nature: 'asset', parentId: parent.body.id });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
    });
    it('a parent chain exceeding 32 hops is treated as corrupt and rejected 400 VALIDATION_FAILED', async () => {
        let parentId;
        // Empirically confirmed against the real service (`MAX_GROUP_CHAIN_HOPS
        // = 32`, masters.service.ts's `resolveParentGroup`): a chain of 34
        // groups (indices 0..33) is exactly deep enough that creating a 35th
        // child of the deepest one walks 33 hops back to the root and trips the
        // `hops > 32` cap. So 34 sequential creates must all succeed, and the
        // 35th — referencing the 34th as parent — must be the one that fails.
        for (let i = 0; i < 34; i += 1) {
            const body = { name: `${TAG} Chain ${i}`, nature: 'asset' };
            if (parentId)
                body['parentId'] = parentId;
            const res = await createGroup(body);
            expect(res.status, `chain hop ${i}: ${JSON.stringify(res.body)}`).toBe(201);
            parentId = res.body.id;
            // Observed once, in a full-suite run only (never in isolation, never
            // reproduced on a second full-suite run): a raw socket parse error
            // (`Parse Error: Expected HTTP/, RTSP/ or ICE/`) partway through this
            // loop. `fileParallelism: false` (vitest.config.ts) rules out
            // cross-file port/socket contention, so the likely cause is `supertest`
            // opening 35 back-to-back ephemeral-port connections against
            // `app.server` with zero spacing. A tiny delay between requests
            // throttles that churn without changing the test's semantics or the
            // load-bearing hop count (AC 13 requires exactly 34 successes then a
            // 35th failure).
            await new Promise((resolve) => setTimeout(resolve, 5));
        }
        const res = await createGroup({ name: `${TAG} Chain Overflow`, nature: 'asset', parentId });
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.fields?.parentId?.[0]).toMatch(/exceeds 32 hops/);
    }, 30_000);
});
//# sourceMappingURL=masters-t0301-ledger-group-graph.test.js.map