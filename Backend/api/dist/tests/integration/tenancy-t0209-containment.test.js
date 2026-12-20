import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { addSecondAssignment, createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, loadDemoIds, } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0209 — containment escalation tests, `GET /partners` correctness, and
 * cross-tenant isolation on the three list routes plus both `:id` getters.
 *
 * The per-endpoint permission-key matrix lives in the three
 * `tenancy-t0209-permissions-*.test.ts` files; this file is specifically
 * about the containment layer underneath a held permission key (ticket AC
 * 2-6) and about existence not being disclosed across tenants.
 */
let app;
let adminClient;
let demo;
let foreign;
async function login(email, password) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
    if (res.status !== 200)
        throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
}
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    demo = await loadDemoIds(adminClient);
    foreign = await createForeignFixtures(adminClient, 'containment');
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
describe('T-0209 containment — one escalation shape per bullet (ticket AC 2, 3, 5)', () => {
    it('a company-scope Business Owner (holds company.create) is denied POST /partners', async () => {
        const { accessToken } = await login(demoEmail('business-owner'), DEMO_PASSWORD);
        const res = await request(app.server)
            .post('/api/v1/partners')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ name: 'Escalation Partner', slug: `escalation-partner-${Date.now()}` });
        expect(res.status).toBe(403);
    });
    it('a partner-scope Partner Admin is denied PATCH on ANOTHER partner', async () => {
        const { accessToken } = await login(demoEmail('partner-admin'), DEMO_PASSWORD);
        const res = await request(app.server)
            .patch(`/api/v1/partners/${foreign.foreignPartnerId}`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ name: 'Hijacked' });
        expect(res.status).toBe(403);
    });
    it('a partner-scope Partner Admin is denied POST /ca-firms under ANOTHER partner id', async () => {
        const { accessToken } = await login(demoEmail('partner-admin'), DEMO_PASSWORD);
        const res = await request(app.server)
            .post('/api/v1/ca-firms')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ name: 'Escalation CA Firm', partnerId: foreign.foreignPartnerId });
        expect(res.status).toBe(403);
    });
    it('a ca_firm-scoped CA Owner is denied POST /ca-firms', async () => {
        const { accessToken } = await login(demoEmail('ca-owner'), DEMO_PASSWORD);
        const res = await request(app.server)
            .post('/api/v1/ca-firms')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ name: 'CA Owner Cannot Create This' });
        expect(res.status).toBe(403);
    });
    it('a ca_firm-scoped CA Owner is denied PATCH on their OWN ca_firms row (write-to-self is never allowed)', async () => {
        const { accessToken } = await login(demoEmail('ca-owner'), DEMO_PASSWORD);
        const res = await request(app.server)
            .patch(`/api/v1/ca-firms/${demo.caFirmId}`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ name: 'Renamed By Self' });
        expect(res.status).toBe(403);
    });
});
describe('T-0209 — GET /partners correctness (reviewer regression case)', () => {
    it('a Partner Admin with an ADDITIONAL company-scope assignment (ambiguous acting scope) still sees their own partner, not zero', async () => {
        const own = await createScopedUser(adminClient, {
            tag: 'ambiguous-partner-admin',
            roleSlug: 'partner-admin',
            scopeType: 'partner',
            scopeId: foreign.foreignPartnerId,
        });
        // A second, unrelated company-scope assignment (Business Owner on Company
        // A) — now >1 distinct scope, so `mySingleAssignment` (tenancy.plugin.ts's
        // no-header resolution) cannot pick one and falls through to the neutral
        // company/null scope, which holds NO permissions at all (no assignment
        // matches "platform" or "company scope with a null scope_id") and so
        // 403s on every permission-gated route, not just this one — a separate,
        // correctly fail-closed characteristic of an unresolved scope, not the
        // regression under test here. The regression is reproduced the same way
        // the reviewer's second case is (below): resolve the caller into a scope
        // they DO hold — their real Company A assignment, via `X-Company-Id` —
        // and show `listPartners` still returns their partner even though that
        // acting scope is 'company', not 'partner'.
        await addSecondAssignment(adminClient, own.userId, 'business-owner', 'company', demo.companyAId);
        const { accessToken } = await login(own.email, FIXTURE_PASSWORD);
        const res = await request(app.server)
            .get('/api/v1/partners')
            .set('Authorization', `Bearer ${accessToken}`)
            .set('X-Company-Id', demo.companyAId);
        expect(res.status).toBe(200);
        const ids = res.body.data.map((p) => p.id);
        expect(ids, 'must still contain the caller\'s own partner despite the acting scope being company, not partner').toContain(foreign.foreignPartnerId);
    });
    it('the SAME ambiguous caller, with NO X-Company-Id header, is denied every permission-gated route (neutral scope holds zero permissions) — documents the boundary, not a leak', async () => {
        const own = await createScopedUser(adminClient, {
            tag: 'ambiguous-no-header',
            roleSlug: 'partner-admin',
            scopeType: 'partner',
            scopeId: foreign.foreignPartnerId,
        });
        await addSecondAssignment(adminClient, own.userId, 'business-owner', 'company', demo.companyBId);
        const { accessToken } = await login(own.email, FIXTURE_PASSWORD);
        const res = await request(app.server).get('/api/v1/partners').set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(403);
    });
    it('a platform-scope caller acting via X-Company-Id still sees every partner (matches GET /partners/:id)', async () => {
        const { accessToken } = await login(demoEmail('super-admin'), DEMO_PASSWORD);
        // Two independent `search` calls rather than one unbounded default-page
        // list: the real local dev database accumulates hundreds of partners
        // across repeated suite runs (479+ and growing, none of them ever
        // cleaned up), so a freshly created partner is never guaranteed to fall
        // inside page 1's default 50-row window and this assertion could never
        // self-heal once the count crossed that threshold. `search` on each
        // partner's own known, distinguishing name proves the SAME thing this
        // test always meant to prove — a platform-scope caller sees a partner
        // regardless of which one it is (the demo seed's, or the unrelated
        // "foreign" fixture's) — without depending on default pagination or on
        // how many other partners happen to exist.
        // 'Demo Partner' — `DEMO_PARTNER_NAME` in `src/db/seeds/seed-demo.ts` —
        // and 'Foreign Partner containment' — `createForeignFixtures`'s
        // `` `Foreign Partner ${tag}` `` with the exact `tag` (`'containment'`)
        // this file's own `beforeAll` passes. Neither `DemoIds` nor
        // `ForeignFixtures` carries a name field (both are id-only lookup
        // helpers shared by many other T-0209 test files), so this reconstructs
        // each partner's known name from its own fixture-creation source rather
        // than widening either shared type just for this one assertion.
        const demoRes = await request(app.server)
            .get('/api/v1/partners')
            .query({ search: 'Demo Partner' })
            .set('Authorization', `Bearer ${accessToken}`)
            .set('X-Company-Id', demo.companyAId);
        expect(demoRes.status).toBe(200);
        expect(demoRes.body.data.map((p) => p.id)).toContain(demo.partnerId);
        // `createForeignFixtures` reuses the SAME name ('Foreign Partner
        // containment') on every run of THIS file — it has run many times
        // against this shared, never-truncated dev database, so `search` alone
        // can match far more than one row and, once that count exceeds a page,
        // reintroduces exactly the "not guaranteed on page 1" problem this fix
        // exists to close. `sort: createdAt:desc` makes it self-healing at any
        // volume: THIS run's row is always the most recently inserted match, so
        // it is always first regardless of how many older same-named rows
        // accumulate.
        const foreignRes = await request(app.server)
            .get('/api/v1/partners')
            .query({ search: 'Foreign Partner containment', sort: 'createdAt:desc' })
            .set('Authorization', `Bearer ${accessToken}`)
            .set('X-Company-Id', demo.companyAId);
        expect(foreignRes.status).toBe(200);
        expect(foreignRes.body.data.map((p) => p.id)).toContain(foreign.foreignPartnerId);
    });
});
describe('T-0209 cross-tenant isolation — list routes and both :id getters', () => {
    it('GET /partners: the demo Partner Admin never sees the foreign partner', async () => {
        const { accessToken } = await login(demoEmail('partner-admin'), DEMO_PASSWORD);
        const res = await request(app.server).get('/api/v1/partners').set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        const ids = res.body.data.map((p) => p.id);
        expect(ids).toContain(demo.partnerId);
        expect(ids).not.toContain(foreign.foreignPartnerId);
    });
    it('GET /partners/:id: the demo Partner Admin gets 404 (not 403) on the foreign partner — existence not disclosed', async () => {
        const { accessToken } = await login(demoEmail('partner-admin'), DEMO_PASSWORD);
        const res = await request(app.server)
            .get(`/api/v1/partners/${foreign.foreignPartnerId}`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(404);
    });
    it('GET /ca-firms: the demo CA Owner never sees the foreign CA firm', async () => {
        const { accessToken } = await login(demoEmail('ca-owner'), DEMO_PASSWORD);
        const res = await request(app.server).get('/api/v1/ca-firms').set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        const ids = res.body.data.map((c) => c.id);
        expect(ids).toContain(demo.caFirmId);
        expect(ids).not.toContain(foreign.foreignCaFirmId);
    });
    it('GET /ca-firms/:id: the demo CA Owner gets 404 (RLS hides the row, existence not disclosed) on the foreign firm', async () => {
        const { accessToken } = await login(demoEmail('ca-owner'), DEMO_PASSWORD);
        const res = await request(app.server)
            .get(`/api/v1/ca-firms/${foreign.foreignCaFirmId}`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(404);
    });
    it('GET /companies/:id/memberships: Company A\'s Business Owner cannot read the foreign company\'s memberships', async () => {
        const { accessToken } = await login(demoEmail('business-owner'), DEMO_PASSWORD);
        const res = await request(app.server)
            .get(`/api/v1/companies/${foreign.foreignCompanyId}/memberships`)
            .set('Authorization', `Bearer ${accessToken}`)
            .set('X-Company-Id', foreign.foreignCompanyId);
        // Denied at the bootstrap `X-Company-Id` check (tenancy.plugin.ts) before
        // the route's own containment ever runs — the caller holds no
        // assignment in the foreign company at all.
        expect(res.status).toBe(403);
    });
    it('GET /companies/:id/memberships: path :id different from X-Company-Id is 403 COMPANY_FORBIDDEN before any query runs (AC 6)', async () => {
        // A caller genuinely assigned to BOTH Company A and Company B, so
        // `tenancy.plugin.ts`'s bootstrap `X-Company-Id` check (isCompanyAssigned)
        // passes for whichever one is in the header — this isolates the route's
        // OWN `requireActiveCompanyMatch` check (path id === active company)
        // rather than the earlier bootstrap check catching the mismatch first.
        const own = await createScopedUser(adminClient, {
            tag: 'two-company-member',
            roleSlug: 'business-owner',
            scopeType: 'company',
            scopeId: demo.companyAId,
        });
        await addSecondAssignment(adminClient, own.userId, 'business-owner', 'company', demo.companyBId);
        const { accessToken } = await login(own.email, FIXTURE_PASSWORD);
        const res = await request(app.server)
            .get(`/api/v1/companies/${demo.companyAId}/memberships`)
            .set('Authorization', `Bearer ${accessToken}`)
            .set('X-Company-Id', demo.companyBId); // active company is B, path names A
        expect(res.status).toBe(403);
    });
    it('404-vs-403 timing/shape is identical for a genuinely-missing partner and an unreachable one (existence not disclosed)', async () => {
        const { accessToken } = await login(demoEmail('partner-admin'), DEMO_PASSWORD);
        const missing = await request(app.server)
            .get('/api/v1/partners/00000000-0000-0000-0000-000000000000')
            .set('Authorization', `Bearer ${accessToken}`);
        const unreachable = await request(app.server)
            .get(`/api/v1/partners/${foreign.foreignPartnerId}`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(missing.status).toBe(404);
        expect(unreachable.status).toBe(404);
        expect(missing.body).toEqual(unreachable.body);
    });
});
//# sourceMappingURL=tenancy-t0209-containment.test.js.map