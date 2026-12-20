import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// See helpers/live-env.ts's doc comment: importing it (for DEMO_PASSWORD)
// also runs its top-level side effect of pointing src/config/env.ts at the
// real Postgres/Redis. src/app.ts itself is only ever reached below via a
// dynamic `import()`, inside `beforeAll`.
import { DEMO_PASSWORD } from './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0205 AC 2 / B10 — two distinct things live in this one file:
 *
 * 1. `describe('tenancy RLS session variables do not leak across pooled
 *    connections...')` below proves real, valuable cross-tenant isolation
 *    end-to-end over HTTP: two different companies' requests, fired
 *    back-to-back through the full authenticated request path on a pool
 *    forced to a single connection, never see each other's data. A reviewer
 *    proved this describe block is NOT, by itself, a proof of the narrower
 *    pooled-connection-reuse guarantee (that a stale `is_local` session
 *    variable cannot survive from one transaction into the next on the same
 *    physical connection): every request in it goes through
 *    `tenancy.plugin.ts`'s own `set_config` calls before any RLS-gated query
 *    runs, and the 403s it asserts actually come from `isCompanyAssigned`
 *    (an un-RLS'd table check in `onRequest`, before RLS ever runs) — not
 *    from RLS itself. This describe block stayed green even when the
 *    reviewer reintroduced the real leak condition (session-scoped
 *    `set_config` instead of transaction-local, `resetSessionVars` removed)
 *    during a live re-exploitation check, because per-request setup
 *    overwrites the variables on every authenticated call regardless of
 *    whether the underlying mechanism is sound. It is a genuine, valuable
 *    test — just not proof of that specific mechanism.
 *
 * 2. `describe('pooled connection reuse discards is_local session
 *    variables...')` below IS that proof. It acquires a `PoolClient`
 *    directly — no HTTP request in between — sets the session variables with
 *    `setSessionVars` inside an explicit transaction, ends the transaction
 *    (COMMIT, then again for ROLLBACK), checks the client back out a second
 *    time (guaranteed to be the SAME physical connection, verified directly
 *    via `pg_backend_pid()`, since `pool.options.max` is forced to 1 below),
 *    and asserts `current_setting` no longer reflects the value — WITHOUT
 *    any new `set_config`/`resetSessionVars` call having run in between.
 *    This is what `plugins/tenancy.plugin.ts` and
 *    `modules/tenancy/tenancy.session.ts` cite as proof of the
 *    pooled-connection-reuse guarantee specifically.
 *
 * `pool.options.max` is forced to 1 in `beforeAll` so there is only ever one
 * physical connection to reuse in this whole file — required by both parts.
 */
let adminClient;
let app;
let companyAId;
let companyAOwnerEmail;
// A second company under a DIFFERENT, brand-new partner — so a legitimate
// "same partner, different company" read (the demo seed's companies A and B
// share one partner) can never explain away a pass here. Only a genuine
// session-variable leak could make company A visible from this user's
// request, or vice versa.
let isolatedCompanyId;
let isolatedOwnerEmail;
const ISOLATED_PASSWORD = 'Isolated@98765';
async function login(email, password) {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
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
    // Deliberately NOT demo-business-owner/demo-super-admin: those accounts are
    // also used by security-regressions.test.ts, and login enforces a single
    // active session per user (docs/open-questions.md #9) — running both test
    // files in parallel (vitest's default) would otherwise have one file's
    // login superseding, and invalidating, the other's mid-test.
    companyAOwnerEmail = 'demo-accountant-manager@demo.booksERP.test';
    // Fixture: a fresh partner + company + business-owner user, unrelated to
    // the demo seed's single shared partner (owner connection bypasses RLS,
    // exactly like a migration does — this is test setup, not the thing under
    // test).
    const { hashPassword } = await import('../../src/lib/password.js');
    const partnerRow = await adminClient.query(`INSERT INTO partners (name, slug) VALUES ($1, $2) RETURNING id`, ['RLS Test Partner', `rls-test-partner-${Date.now()}`]);
    const partnerId = partnerRow.rows[0].id;
    const companyRow2 = await adminClient.query(`INSERT INTO companies (partner_id, name) VALUES ($1, $2) RETURNING id`, [partnerId, 'RLS Test Isolated Company']);
    isolatedCompanyId = companyRow2.rows[0].id;
    isolatedOwnerEmail = `rls-test-owner-${Date.now()}@test.local`;
    const passwordHash = await hashPassword(ISOLATED_PASSWORD);
    const userRow = await adminClient.query(`INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, $3, 'active') RETURNING id`, [isolatedOwnerEmail, passwordHash, 'RLS Test Owner']);
    const isolatedUserId = userRow.rows[0].id;
    const roleRow = await adminClient.query(`SELECT id FROM roles WHERE slug = 'business-owner' AND partner_id IS NULL`);
    await adminClient.query(`INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'company', $3)`, [isolatedUserId, roleRow.rows[0].id, isolatedCompanyId]);
    const [{ buildApp }, { pool }] = await Promise.all([import('../../src/app.js'), import('../../src/db/client.js')]);
    // Force every request in this file onto the same physical connection.
    pool.options.max = 1;
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await app.close();
    // Deliberately NOT deleting the fixture user/company/partner: logging in
    // (unavoidable — that's how a real request is authenticated) writes a real
    // `audit_log` row referencing this user, and `audit_log` is insert-only at
    // the database level (HANDOFF rule 3, migration 0001's
    // `audit_log_is_append_only` trigger) — it rejects DELETE unconditionally,
    // by design, so nothing that row references can be hard-deleted either.
    // The fixture rows (name-prefixed `RLS Test ...`, email-prefixed
    // `rls-test-owner-...`) are harmless, uniquely-named residue in the local
    // dev database, exactly like any other data this suite's demo-user logins
    // add to `audit_log` itself.
    await adminClient.end();
});
describe('tenancy RLS session variables do not leak across pooled connections (T-0205 AC 2, B10)', () => {
    it('each request only ever sees the company it authenticated into, even back-to-back on one connection', async () => {
        const demoOwner = await login(companyAOwnerEmail, DEMO_PASSWORD);
        const isolatedOwner = await login(isolatedOwnerEmail, ISOLATED_PASSWORD);
        // Sanity: each can read their own company.
        const ownRead1 = await request(app.server)
            .get(`/api/v1/companies/${companyAId}`)
            .set('Authorization', `Bearer ${demoOwner.accessToken}`)
            .set('X-Company-Id', companyAId);
        expect(ownRead1.status).toBe(200);
        const ownRead2 = await request(app.server)
            .get(`/api/v1/companies/${isolatedCompanyId}`)
            .set('Authorization', `Bearer ${isolatedOwner.accessToken}`)
            .set('X-Company-Id', isolatedCompanyId);
        expect(ownRead2.status).toBe(200);
        // The actual leak check, fired immediately back-to-back on the single
        // pooled connection: neither can read the other's company. If
        // `app.company_id`/`app.partner_id` ever survived from one request's
        // transaction into the next request's on the same physical connection,
        // one of these would incorrectly return 200 instead of 403.
        const crossRead1 = await request(app.server)
            .get(`/api/v1/companies/${isolatedCompanyId}`)
            .set('Authorization', `Bearer ${demoOwner.accessToken}`)
            .set('X-Company-Id', isolatedCompanyId);
        expect(crossRead1.status).toBe(403);
        const crossRead2 = await request(app.server)
            .get(`/api/v1/companies/${companyAId}`)
            .set('Authorization', `Bearer ${isolatedOwner.accessToken}`)
            .set('X-Company-Id', companyAId);
        expect(crossRead2.status).toBe(403);
        // And once more in the opposite order, to rule out any leak that only
        // shows up in one direction.
        const crossRead3 = await request(app.server)
            .get(`/api/v1/companies/${companyAId}`)
            .set('Authorization', `Bearer ${isolatedOwner.accessToken}`)
            .set('X-Company-Id', companyAId);
        expect(crossRead3.status).toBe(403);
        const crossRead4 = await request(app.server)
            .get(`/api/v1/companies/${isolatedCompanyId}`)
            .set('Authorization', `Bearer ${demoOwner.accessToken}`)
            .set('X-Company-Id', isolatedCompanyId);
        expect(crossRead4.status).toBe(403);
    });
    it('a request with no X-Company-Id never inherits a company scope from an earlier request', async () => {
        const demoOwner = await login(companyAOwnerEmail, DEMO_PASSWORD);
        // Establish company A as the active scope.
        await request(app.server)
            .get(`/api/v1/companies/${companyAId}`)
            .set('Authorization', `Bearer ${demoOwner.accessToken}`)
            .set('X-Company-Id', companyAId);
        const isolatedOwner = await login(isolatedOwnerEmail, ISOLATED_PASSWORD);
        // No X-Company-Id: B7 resolves this from the isolated owner's own single
        // assignment. If company A's session variables had leaked, this would
        // resolve to (or be able to read into) company A instead.
        const res = await request(app.server)
            .get('/api/v1/companies')
            .set('Authorization', `Bearer ${isolatedOwner.accessToken}`);
        expect(res.status).toBe(200);
        const ids = res.body.map((c) => c.id);
        expect(ids).toContain(isolatedCompanyId);
        expect(ids).not.toContain(companyAId);
    });
});
describe('pooled connection reuse discards is_local session variables at the transaction boundary (T-0205 AC 2, B10 — direct proof)', () => {
    // Empirically confirmed against the real local Postgres (docker-compose)
    // before writing this assertion: once a custom `app.*` GUC has been set
    // with `set_config(name, value, true)` inside a transaction, and that
    // transaction ends (COMMIT or ROLLBACK) without any further SET, the very
    // next `current_setting(name, true)` on that same connection returns an
    // EMPTY STRING, not SQL NULL — matching this codebase's own convention for
    // "unset" (`setSessionVars` passes `vars.companyId ?? ''`, never a bare
    // null, to `set_config`). Asserting `toBe('')` here is therefore the
    // precise, verified expectation, not a guess.
    it('a COMMIT discards the session var before the connection is checked out again', async () => {
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        // beforeAll above forces pool.options.max = 1, so there is only one
        // physical connection available to this whole file — the two connect()
        // calls below are guaranteed to hand back the SAME connection. Proven
        // directly via pg_backend_pid() below, not merely assumed from max: 1.
        const client1 = await pool.connect();
        const pidBefore = (await client1.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
        await client1.query('BEGIN');
        await setSessionVars(client1, {
            userId: '00000000-0000-0000-0000-0000000000aa',
            scopeType: 'company',
            companyId: companyAId,
            partnerId: null,
        });
        // Sanity: visible inside the same still-open transaction.
        const inTxn = await client1.query("SELECT current_setting('app.company_id', true) AS v");
        expect(inTxn.rows[0].v).toBe(companyAId);
        await client1.query('COMMIT');
        client1.release();
        // Second checkout — with pool.options.max = 1 this MUST be the exact
        // same physical connection as client1, confirmed via the backend pid.
        const client2 = await pool.connect();
        try {
            const pid2 = (await client2.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            expect(pid2, 'this must be the same physical connection, not a fresh backend').toBe(pidBefore);
            // The actual proof: no setSessionVars/resetSessionVars call has run
            // since the COMMIT above. If the is_local session variable had
            // survived the transaction boundary, this would still read back
            // companyAId instead of the empty-string "unset" value.
            const afterReuse = await client2.query("SELECT current_setting('app.company_id', true) AS v");
            expect(afterReuse.rows[0].v).toBe('');
        }
        finally {
            client2.release();
        }
    });
    it('a ROLLBACK discards the session var before the connection is checked out again', async () => {
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        const client1 = await pool.connect();
        const pidBefore = (await client1.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
        await client1.query('BEGIN');
        await setSessionVars(client1, {
            userId: '00000000-0000-0000-0000-0000000000bb',
            scopeType: 'company',
            companyId: isolatedCompanyId,
            partnerId: null,
        });
        const inTxn = await client1.query("SELECT current_setting('app.company_id', true) AS v");
        expect(inTxn.rows[0].v).toBe(isolatedCompanyId);
        await client1.query('ROLLBACK');
        client1.release();
        const client2 = await pool.connect();
        try {
            const pid2 = (await client2.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            expect(pid2, 'this must be the same physical connection, not a fresh backend').toBe(pidBefore);
            const afterReuse = await client2.query("SELECT current_setting('app.company_id', true) AS v");
            expect(afterReuse.rows[0].v).toBe('');
        }
        finally {
            client2.release();
        }
    });
});
//# sourceMappingURL=tenancy.rls.test.js.map