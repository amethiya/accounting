import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createBareUser, loadDemoIds } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0209 — `POST /companies/:id/memberships`: an unknown `userId` is
 * rejected as `404 NOT_FOUND` before the insert (not the FK violation's
 * `500`), and calling it twice with the same `userId` is idempotent — same
 * membership row both times, not a `409` and not a duplicate row.
 */
let app;
let adminClient;
let demo;
async function login(email) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
    if (res.status !== 200)
        throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
}
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    demo = await loadDemoIds(adminClient);
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
describe('T-0209 — POST /companies/:id/memberships edge cases', () => {
    it('an unknown userId is 404 NOT_FOUND, not a 500 FK violation', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .post(`/api/v1/companies/${demo.companyAId}/memberships`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ userId: '00000000-0000-0000-0000-000000000000' });
        expect(res.status).toBe(404);
    });
    it('calling it twice with the same userId is idempotent — same membership row, 201 both times', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const target = await createBareUser(adminClient, 'idempotent-membership');
        const first = await request(app.server)
            .post(`/api/v1/companies/${demo.companyAId}/memberships`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ userId: target.userId });
        expect(first.status).toBe(201);
        const second = await request(app.server)
            .post(`/api/v1/companies/${demo.companyAId}/memberships`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ userId: target.userId });
        expect(second.status).toBe(201);
        expect(second.body.id).toBe(first.body.id);
        const rows = await adminClient.query(`SELECT id FROM company_memberships WHERE user_id = $1 AND company_id = $2`, [
            target.userId,
            demo.companyAId,
        ]);
        expect(rows.rowCount).toBe(1);
    });
});
//# sourceMappingURL=tenancy-t0209-memberships.test.js.map