import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import './helpers/live-env.js';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0301 — two things this file proves, both flowing from the ticket's
 * "Permission keys" section:
 *
 * 1. **The company-tier caveat (open question #34), asserted explicitly.**
 *    `tenancy.plugin.ts`'s `isCompanyAssigned` only admits a `platform`-scoped
 *    assignment or an EXACT `company`-scoped assignment on the target
 *    company — never a `partner`- or `ca_firm`-scoped one, even though the
 *    demo CA firm is genuinely engaged on Demo Company A
 *    (`ensureCaFirmClient`, seed-demo.ts). So Partner Admin, Partner Staff,
 *    CA Owner, CA Manager, CA Staff and Article/Intern — despite four of
 *    them holding `masters.view`/`.create`/`.edit` in the seed — cannot
 *    reach a single masters endpoint with Company A's `X-Company-Id`: they
 *    are denied `403 COMPANY_FORBIDDEN` at `tenancy.plugin.ts`, before
 *    `rbac.plugin.ts` ever runs. This is PRE-EXISTING (T-0209/T-0205), not
 *    something T-0301 introduces, and it must NOT be "fixed" by loosening
 *    `isCompanyAssigned` here (ticket scope-out) — when open question #34 is
 *    eventually resolved, these assertions should flip loudly (a role that
 *    used to get 403 now gets 200/201) rather than silently.
 * 2. **Positive controls** — a platform-scoped role (Super Admin) and a
 *    genuinely same-company role (Business Owner, Company A) both reach past
 *    this same gate and get a real success, proving `COMPANY_FORBIDDEN`
 *    above is real, targeted enforcement and not "everyone is always
 *    forbidden here."
 *
 * The generic permission-KEY layer (does each of the 40 routes' declared
 * `requiredPermission` allow/deny the right 16 roles) is covered by
 * `rbac-matrix-masters-{a,b,c,d}.test.ts`; the `COMPANY_REQUIRED` guard
 * (no `X-Company-Id` at all) is covered by `masters-t0301-company-required
 * .test.ts`. This file is the third, distinct layer: a client company header
 * a role's OWN scope can never satisfy, regardless of which permission keys
 * it holds.
 */
let app;
let adminClient;
let demo;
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
const TIER_GAP_ROLES = ['partner-admin', 'partner-staff', 'ca-owner', 'ca-manager', 'ca-staff', 'article-intern'];
describe('T-0301 — company-tier caveat (open question #34): partner/ca_firm-scoped roles cannot reach masters on a client company', () => {
    it.each(TIER_GAP_ROLES.map((slug) => [slug]))('%s: GET /masters/ledgers with Company A\'s X-Company-Id is 403 COMPANY_FORBIDDEN, not a permission-layer denial', async (slug) => {
        const token = await loginAs(app, slug);
        const res = await request(app.server)
            .get('/api/v1/masters/ledgers')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
        expect(res.status, `${slug}: expected 403, got ${res.status} ${JSON.stringify(res.body)}`).toBe(403);
        expect(res.body?.error?.code).toBe('COMPANY_FORBIDDEN');
        // Specifically NOT the permission layer's own denial shape — this is a
        // tenancy-plugin rejection that happens BEFORE rbac.plugin runs, per
        // the ticket's own "the key is necessary and not sufficient" section.
        expect(res.body?.error?.message).not.toMatch(/^Missing required permission/);
    });
    it.each(TIER_GAP_ROLES.map((slug) => [slug]))('%s: POST /masters/ledger-groups with Company A\'s X-Company-Id is also 403 COMPANY_FORBIDDEN (not just the GET verb)', async (slug) => {
        const token = await loginAs(app, slug);
        const res = await request(app.server)
            .post('/api/v1/masters/ledger-groups')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ name: `Tier Gap Probe ${slug} ${Date.now()}`, nature: 'asset' });
        expect(res.status, `${slug}: expected 403, got ${res.status} ${JSON.stringify(res.body)}`).toBe(403);
        expect(res.body?.error?.code).toBe('COMPANY_FORBIDDEN');
    });
});
describe('T-0301 — positive controls: the COMPANY_FORBIDDEN gate above is real, targeted enforcement, not a global block', () => {
    it('super-admin (platform scope): GET /masters/ledgers with Company A\'s X-Company-Id succeeds', async () => {
        const token = await loginAs(app, 'super-admin');
        const res = await request(app.server)
            .get('/api/v1/masters/ledgers')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.data)).toBe(true);
    });
    it('business-owner (company scope, IS Company A): GET /masters/ledgers with Company A\'s X-Company-Id succeeds', async () => {
        const token = await loginAs(app, 'business-owner');
        const res = await request(app.server)
            .get('/api/v1/masters/ledgers')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.data)).toBe(true);
    });
    it('business-owner (company scope, IS Company A): POST /masters/ledger-groups with Company A\'s X-Company-Id succeeds (201)', async () => {
        const token = await loginAs(app, 'business-owner');
        const res = await request(app.server)
            .post('/api/v1/masters/ledger-groups')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ name: `Tier Gap Positive Control ${Date.now()}`, nature: 'asset' });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
    });
});
//# sourceMappingURL=masters-t0301-tier-caveat.test.js.map