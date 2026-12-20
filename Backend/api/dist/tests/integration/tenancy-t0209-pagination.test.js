import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createBareUser, loadDemoIds } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0209 — pagination on all three list routes: page boundaries,
 * `total`/`totalPages` arithmetic, `search` (including partner `slug`
 * search), a rejected sort field, and an empty result being `200` with an
 * empty `data` array, never an error.
 */
let app;
let adminClient;
let demo;
const TAG = `pg-${Date.now()}`;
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
    // 5 extra partners, all platform-visible, with a unique tag in both name
    // and slug so this file's pagination arithmetic is unaffected by any
    // other suite's fixture partners/ca-firms/memberships.
    for (let i = 0; i < 5; i += 1) {
        await adminClient.query(`INSERT INTO partners (name, slug) VALUES ($1, $2)`, [`${TAG} Partner ${i}`, `${TAG}-partner-${i}`]);
    }
    for (let i = 0; i < 5; i += 1) {
        await adminClient.query(`INSERT INTO ca_firms (name, partner_id) VALUES ($1, $2)`, [`${TAG} CA Firm ${i}`, demo.partnerId]);
    }
    for (let i = 0; i < 5; i += 1) {
        const u = await createBareUser(adminClient, `${TAG}-member-${i}`);
        await adminClient.query(`INSERT INTO company_memberships (user_id, company_id) VALUES ($1, $2)`, [u.userId, demo.companyAId]);
    }
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
describe('T-0209 pagination — GET /partners', () => {
    it('page boundaries and total/totalPages arithmetic', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const page1 = await request(app.server)
            .get('/api/v1/partners')
            .query({ page: 1, pageSize: 2, search: TAG })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(page1.status).toBe(200);
        expect(page1.body.total).toBe(5);
        expect(page1.body.totalPages).toBe(3);
        expect(page1.body.data).toHaveLength(2);
        const page3 = await request(app.server)
            .get('/api/v1/partners')
            .query({ page: 3, pageSize: 2, search: TAG })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(page3.status).toBe(200);
        expect(page3.body.data).toHaveLength(1); // 5 total, 2 per page: last page has the remainder
        expect(page3.body.total).toBe(5);
        expect(page3.body.totalPages).toBe(3);
        // No overlap between pages.
        const ids1 = page1.body.data.map((p) => p.id);
        const ids3 = page3.body.data.map((p) => p.id);
        expect(ids1.some((id) => ids3.includes(id))).toBe(false);
    });
    it('search narrows by name', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/partners')
            .query({ search: `${TAG} Partner 2` })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(res.body.total).toBe(1);
        expect(res.body.data[0].name).toBe(`${TAG} Partner 2`);
    });
    it('search narrows by slug too', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/partners')
            .query({ search: `${TAG}-partner-3` })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(res.body.total).toBe(1);
        expect(res.body.data[0].slug).toBe(`${TAG}-partner-3`);
    });
    it('an unlisted sort field is rejected with 400 VALIDATION_FAILED', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/partners')
            .query({ sort: 'notAField:asc' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('an empty result is 200 with an empty data array, not an error', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/partners')
            .query({ search: 'no-such-partner-should-ever-match-this-string' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.total).toBe(0);
        expect(res.body.totalPages).toBe(1);
    });
});
describe('T-0209 pagination — GET /ca-firms', () => {
    it('page boundaries and total/totalPages arithmetic', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const page1 = await request(app.server)
            .get('/api/v1/ca-firms')
            .query({ page: 1, pageSize: 2, search: TAG })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(page1.status).toBe(200);
        expect(page1.body.total).toBe(5);
        expect(page1.body.totalPages).toBe(3);
        expect(page1.body.data).toHaveLength(2);
    });
    it('an unlisted sort field is rejected with 400 VALIDATION_FAILED', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/ca-firms')
            .query({ sort: 'notAField:asc' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
    it('an empty result is 200 with an empty data array, not an error', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get('/api/v1/ca-firms')
            .query({ search: 'no-such-ca-firm-should-ever-match-this-string' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.total).toBe(0);
        expect(res.body.totalPages).toBe(1);
    });
});
describe('T-0209 pagination — GET /companies/:id/memberships', () => {
    it('page boundaries and total/totalPages arithmetic', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const page1 = await request(app.server)
            .get(`/api/v1/companies/${demo.companyAId}/memberships`)
            .query({ page: 1, pageSize: 3 })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(page1.status).toBe(200);
        // At least the 5 fixture memberships this file added, on top of
        // whatever else exists — pageSize=3 with >=5 rows means at least 2 pages.
        expect(page1.body.total).toBeGreaterThanOrEqual(5);
        expect(page1.body.data).toHaveLength(3);
        expect(page1.body.totalPages).toBeGreaterThanOrEqual(2);
    });
    it('an unlisted sort field is rejected with 400 VALIDATION_FAILED', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .get(`/api/v1/companies/${demo.companyAId}/memberships`)
            .query({ sort: 'notAField:asc' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
});
//# sourceMappingURL=tenancy-t0209-pagination.test.js.map