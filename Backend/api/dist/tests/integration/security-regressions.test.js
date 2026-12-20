import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Importing this (for its named exports) also runs its top-level side
// effect — pointing src/config/env.ts at the real Postgres/Redis — since an
// ES module's body executes once, on first import, regardless of which
// bindings are pulled from it. See that file's doc comment for why
// `src/app.ts` itself must still only be reached via a dynamic `import()`
// below, inside `beforeAll`, never a static import in this file.
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
// `import type` is erased entirely at compile time — it never emits a JS
// import statement, so this does NOT violate the "app.js must only be
// reached via a dynamic import()" rule above; it only borrows buildApp's
// TYPE for the `let buildApp` declaration.
import { readyTestApp } from './helpers/test-app.js';
/**
 * Regression tests for the privilege-escalation chain reviewer found and
 * proved live (B1, B2, B3), plus HANDOFF §5.4's fail-closed default (B5).
 * Runs against the real, locally-running Postgres/Redis (docker-compose) —
 * see `helpers/live-env.ts` for why a dynamic import is required below:
 * `src/app.ts` (and everything it imports) reads `src/config/env.ts` at
 * module-import time, so it cannot be a static import in this file — that
 * would resolve before `helpers/live-env.ts`'s process.env overrides run.
 *
 * Every test authenticates as a real seeded demo user (`src/db/seeds/seed-demo.ts`)
 * over real HTTP (`supertest`) and asserts on the real HTTP response — these
 * are not unit tests of the service functions, they are the same kind of
 * proof reviewer's live curl exploits were.
 */
// Owner-role connection (bypasses RLS, like migrations) — used ONLY to look
// up fixture ids (company/role/user ids) that already exist from the demo
// seed, never to assert anything about tenant isolation itself.
let adminClient;
let app;
let buildApp;
let companyAId;
let superAdminUserId;
let businessOwnerUserId;
let platformRoleId; // super-admin's role id (platform scope)
async function login(email) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
    if (res.status !== 200) {
        throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return res.body;
}
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    const companyRow = await adminClient.query(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
    companyAId = companyRow.rows[0].id;
    const superAdmin = await adminClient.query(`SELECT id FROM users WHERE lower(email) = lower($1)`, [
        demoEmail('super-admin'),
    ]);
    superAdminUserId = superAdmin.rows[0].id;
    const businessOwner = await adminClient.query(`SELECT id FROM users WHERE lower(email) = lower($1)`, [demoEmail('business-owner')]);
    businessOwnerUserId = businessOwner.rows[0].id;
    const superAdminRole = await adminClient.query(`SELECT id FROM roles WHERE slug = 'super-admin' AND partner_id IS NULL`);
    platformRoleId = superAdminRole.rows[0].id;
    ({ buildApp } = await import('../../src/app.js'));
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
describe('B1 — assignRole privilege escalation is closed', () => {
    it('a company-scoped Business Owner cannot grant themselves the platform Super Admin role', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .post(`/api/v1/users/${businessOwnerUserId}/role-assignments`)
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ roleId: platformRoleId, scopeType: 'platform' });
        expect(res.status).toBe(403);
    });
    it("cannot assign a role into a scope that does not match the role's own scope", async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const auditorRole = await adminClient.query(`SELECT id FROM roles WHERE slug = 'auditor' AND partner_id IS NULL`);
        const auditorRoleId = auditorRole.rows[0].id;
        const res = await request(app.server)
            .post(`/api/v1/users/${businessOwnerUserId}/role-assignments`)
            .set('Authorization', `Bearer ${accessToken}`)
            // Company-scoped role, but claiming to assign it at platform scope.
            .send({ roleId: auditorRoleId, scopeType: 'platform' });
        expect(res.status).toBe(403);
    });
    it('a platform Super Admin can still assign roles anywhere (no regression)', async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const salesUserRole = await adminClient.query(`SELECT id FROM roles WHERE slug = 'sales-user' AND partner_id IS NULL`);
        const salesUserRoleId = salesUserRole.rows[0].id;
        try {
            const res = await request(app.server)
                .post(`/api/v1/users/${businessOwnerUserId}/role-assignments`)
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ roleId: salesUserRoleId, scopeType: 'company', scopeId: companyAId });
            // 409 if a previous run of this suite already left the assignment in place.
            expect([201, 409]).toContain(res.status);
        }
        finally {
            // Clean up unconditionally, regardless of which branch the assignment
            // call took. A 409 response has no assignment id to hand the DELETE
            // route, so the reliable cleanup is a direct delete by
            // (user, role, scope) rather than depending on having captured an id
            // from a 201 — otherwise a 409 leaves the row in place permanently
            // (exactly the dirty-state class of bug this regression covers).
            await adminClient.query(`DELETE FROM user_role_assignments WHERE user_id = $1 AND role_id = $2 AND scope_type = 'company' AND scope_id = $3`, [businessOwnerUserId, salesUserRoleId, companyAId]);
        }
    });
});
describe('B2 — cross-tenant session leakage is closed', () => {
    it("a company-scoped Business Owner cannot read the platform Super Admin's live sessions", async () => {
        // Establish a real, live session for the super admin first.
        await login(demoEmail('super-admin'));
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .get(`/api/v1/users/${superAdminUserId}/sessions`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(404);
        expect(JSON.stringify(res.body)).not.toMatch(/deviceLabel|ipAddress|userAgent/);
    });
    it("a company-scoped Business Owner cannot revoke the platform Super Admin's session", async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .delete(`/api/v1/users/${superAdminUserId}/sessions/00000000-0000-0000-0000-000000000000`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(404);
    });
    it("platform staff CAN still read any user's sessions (no regression)", async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get(`/api/v1/users/${businessOwnerUserId}/sessions`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });
    it('a user can still read their own sessions through the admin endpoint (self-containment)', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .get(`/api/v1/users/${businessOwnerUserId}/sessions`)
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });
});
describe('B3 — cross-scope effective-permissions leakage is closed', () => {
    it("a company-scoped Business Owner cannot read the platform Super Admin's permission set", async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .get(`/api/v1/users/${superAdminUserId}/effective-permissions`)
            .query({ scopeType: 'platform' })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(403);
    });
    it('a user can still read their own effective permissions in their own scope (no regression)', async () => {
        const { accessToken } = await login(demoEmail('business-owner'));
        const res = await request(app.server)
            .get(`/api/v1/users/${businessOwnerUserId}/effective-permissions`)
            .query({ scopeType: 'company', scopeId: companyAId })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.permissions)).toBe(true);
    });
    it("platform staff CAN still read any user's permissions in any scope (no regression)", async () => {
        const { accessToken } = await login(demoEmail('super-admin'));
        const res = await request(app.server)
            .get(`/api/v1/users/${businessOwnerUserId}/effective-permissions`)
            .query({ scopeType: 'company', scopeId: companyAId })
            .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(200);
    });
});
describe('B5 — fail-closed default (HANDOFF §5.4)', () => {
    it('a route declaring no requiredPermission/public/selfService denies even an authenticated caller', async () => {
        // rbac.plugin.ts's fail-closed check is a global onRequest hook, so
        // registering one throwaway route with no `config` at all on a fresh
        // app instance (routes must be registered before `.ready()` locks
        // routing) exercises the real plugin end-to-end, without needing a
        // dedicated "intentionally broken" production route.
        const throwawayApp = buildApp();
        throwawayApp.get('/api/v1/__no_permission_declared_test_only', async () => ({ ok: true }));
        await readyTestApp(throwawayApp);
        try {
            const { accessToken } = await login(demoEmail('business-owner'));
            const res = await request(throwawayApp.server)
                .get('/api/v1/__no_permission_declared_test_only')
                .set('Authorization', `Bearer ${accessToken}`);
            expect(res.status).toBe(403);
        }
        finally {
            await throwawayApp.close();
        }
    });
});
//# sourceMappingURL=security-regressions.test.js.map