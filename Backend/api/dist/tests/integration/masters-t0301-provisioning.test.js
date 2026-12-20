import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoUserId } from './helpers/t0209-fixtures.js';
import { findMasterIdByExactName, loginAs } from './helpers/t0301-fixtures.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
import { AUDIT_ACTIONS } from '../../src/common/audit-contract.js';
/**
 * T-0301 AC 6, plus the ticket's explicit FK-ordering regression test — the
 * T-0210 shape, locked in permanently for masters provisioning specifically.
 *
 * `provisionCompanyDefaults` MUST run inside `createCompany`'s widened-scope
 * block, AFTER `setSessionVars(..., companyId: company.id, ...)` — outside
 * that block the caller's restored session has `app.company_id = null` and
 * every insert fails the `WITH CHECK` (`tenancy.service.ts`'s own doc
 * comment on the import). This is only observable for a caller whose scope
 * ISN'T `platform` — a platform-scoped session's `app_is_platform_scope()`
 * bypass would mask the bug (WITH CHECK would pass regardless of
 * `app.company_id`), so this suite reproduces it with a `partner`-scoped
 * caller (Partner Admin, creating a company under their own partner).
 */
let app;
let adminClient;
let partnerId;
let partnerAdminUserId;
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    const row = await adminClient.query(`SELECT id FROM partners WHERE slug = 'demo-partner'`);
    if (!row.rows[0])
        throw new Error('Demo partner not found — run `pnpm db:seed` first.');
    partnerId = row.rows[0].id;
    partnerAdminUserId = await demoUserId(adminClient, 'partner-admin');
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
}, 30_000);
afterAll(async () => {
    await adminClient.end();
    await app.close();
});
async function auditRowCount(companyId) {
    const res = await adminClient.query(`SELECT COUNT(*)::text AS n FROM audit_log WHERE entity_type = 'company' AND entity_id = $1 AND action = $2`, [companyId, AUDIT_ACTIONS.MASTER_DEFAULTS_PROVISIONED]);
    return Number(res.rows[0].n);
}
describe('T-0301 AC 6 — POST /companies provisions defaults in the same transaction', () => {
    let companyId;
    beforeAll(async () => {
        const token = await loginAs(app, 'super-admin');
        const res = await request(app.server)
            .post('/api/v1/companies')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: `T-0301 Provisioning Co ${Date.now()}`, stateCode: '27' });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        companyId = res.body.id;
    });
    it('26 ledger groups, 29 ledgers, 10 tax rates, 25 expense categories — every expense category has a non-null ledgerId', async () => {
        const token = await loginAs(app, 'super-admin');
        const headers = (path) => request(app.server).get(path).query({ status: 'all', pageSize: 200 }).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
        const groups = await headers('/api/v1/masters/ledger-groups');
        expect(groups.status).toBe(200);
        expect(groups.body.total).toBe(26);
        expect(groups.body.data).toHaveLength(26);
        const ledgers = await headers('/api/v1/masters/ledgers');
        expect(ledgers.status).toBe(200);
        expect(ledgers.body.total).toBe(29);
        const taxRates = await headers('/api/v1/masters/tax-rates');
        expect(taxRates.status).toBe(200);
        expect(taxRates.body.total).toBe(10);
        const expenseCategories = await headers('/api/v1/masters/expense-categories');
        expect(expenseCategories.status).toBe(200);
        expect(expenseCategories.body.total).toBe(25);
        for (const row of expenseCategories.body.data) {
            expect(row.ledgerId, `expense category "${row.name}" must have a non-null ledgerId`).not.toBeNull();
        }
    });
    it('exactly one masters.defaults_provisioned audit row was written by the POST /companies call itself', async () => {
        expect(await auditRowCount(companyId)).toBe(1);
    });
    it('calling provisionCompanyDefaults a second time (correctly scoped) changes no counts, creates no duplicates, and writes a SECOND audit row (one per call, not one per company)', async () => {
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        const mastersService = await import('../../src/modules/masters/masters.service.js');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await setSessionVars(client, { userId: partnerAdminUserId, scopeType: 'platform', companyId, partnerId: null, caFirmId: null });
            const counts = await mastersService.provisionCompanyDefaults(client, companyId, { userId: partnerAdminUserId });
            expect(counts).toEqual({ ledgerGroups: 26, ledgers: 29, taxRates: 10, expenseCategories: 25 });
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        expect(await auditRowCount(companyId)).toBe(2);
        const token = await loginAs(app, 'super-admin');
        const groups = await request(app.server)
            .get('/api/v1/masters/ledger-groups')
            .query({ status: 'all', pageSize: 200 })
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId);
        expect(groups.body.total, 'no duplicate ledger groups after a second provisioning call').toBe(26);
    });
});
describe('T-0301 — FK-ordering regression (T-0210 shape): provisioning outside the widened scope fails; inside it succeeds', () => {
    let companyId;
    beforeAll(async () => {
        // Created as Partner Admin (a `partner`-scoped role) specifically — a
        // `platform`-scoped caller's `app_is_platform_scope()` bypass would mask
        // this regression regardless of `app.company_id` (see module doc
        // comment).
        const token = await loginAs(app, 'partner-admin');
        const res = await request(app.server)
            .post('/api/v1/companies')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: `T-0301 FK Regression Co ${Date.now()}`, stateCode: '27' });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        companyId = res.body.id;
    });
    it('provisionCompanyDefaults called with the session scoped to `partner` but companyId NOT widened (the pre-T-0210-fix shape) throws a row-level security error', async () => {
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        const mastersService = await import('../../src/modules/masters/masters.service.js');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            // Deliberately the BUGGY shape: partner scope, but `companyId: null` —
            // exactly what the caller's session looks like AFTER
            // `withTemporaryScope` has already restored it, i.e. what running
            // `provisionCompanyDefaults` OUTSIDE that block would see.
            await setSessionVars(client, { userId: partnerAdminUserId, scopeType: 'partner', companyId: null, partnerId, caFirmId: null });
            await expect(mastersService.provisionCompanyDefaults(client, companyId, { userId: partnerAdminUserId })).rejects.toThrow(/row-level security/i);
        }
        finally {
            await client.query('ROLLBACK').catch(() => undefined);
            client.release();
        }
    });
    it('provisionCompanyDefaults called with companyId correctly widened succeeds (the T-0210 fix\'s actual shape — locked in permanently)', async () => {
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        const mastersService = await import('../../src/modules/masters/masters.service.js');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await setSessionVars(client, { userId: partnerAdminUserId, scopeType: 'partner', companyId, partnerId, caFirmId: null });
            const counts = await mastersService.provisionCompanyDefaults(client, companyId, { userId: partnerAdminUserId });
            expect(counts).toEqual({ ledgerGroups: 26, ledgers: 29, taxRates: 10, expenseCategories: 25 });
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
    });
});
/**
 * `reviewer` finding (T-0301): nothing protected the fix that made
 * provisioning idempotent-without-reverting-a-rename — reverting all three
 * provisioning repositories' `ON CONFLICT ... DO NOTHING` back to the
 * original `ON CONFLICT ... DO UPDATE SET name = EXCLUDED.name` left all 294
 * existing masters tests green, because none of them renamed a system row
 * and then re-provisioned. This suite closes that gap for all four
 * provisioning-touched resources (ledger group, ledger, tax rate, expense
 * category), and separately proves the test itself is load-bearing (would
 * actually catch the regression), not just green by construction.
 */
describe('T-0301 reviewer finding 6 — a case-only rename of a system row survives re-provisioning', () => {
    let companyId;
    let ledgerGroupId;
    let ledgerId;
    let taxRateId;
    let expenseCategoryId;
    let token;
    async function auditUpdatedCount(entityType, entityId) {
        const res = await adminClient.query(`SELECT COUNT(*)::text AS n FROM audit_log WHERE entity_type = $1 AND entity_id = $2 AND action = $3`, [entityType, entityId, AUDIT_ACTIONS.MASTER_UPDATED]);
        return Number(res.rows[0].n);
    }
    async function nameOf(resource, id) {
        const res = await request(app.server)
            .get(`/api/v1/masters/${resource}`)
            .query({ status: 'all', pageSize: 200 })
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId);
        expect(res.status).toBe(200);
        const rows = res.body.data;
        return rows.find((r) => r.id === id)?.name;
    }
    beforeAll(async () => {
        token = await loginAs(app, 'super-admin');
        const res = await request(app.server)
            .post('/api/v1/companies')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: `T-0301 Rename Survives Co ${Date.now()}`, stateCode: '27' });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        companyId = res.body.id;
        ledgerGroupId = (await findMasterIdByExactName(app, token, companyId, 'ledger-groups', 'Sundry Debtors'));
        ledgerId = (await findMasterIdByExactName(app, token, companyId, 'ledgers', 'Cash'));
        taxRateId = (await findMasterIdByExactName(app, token, companyId, 'tax-rates', 'GST 18%'));
        expenseCategoryId = (await findMasterIdByExactName(app, token, companyId, 'expense-categories', 'Rent'));
        expect(ledgerGroupId, 'seeded "Sundry Debtors" ledger group must exist').toBeDefined();
        expect(ledgerId, 'seeded "Cash" ledger must exist').toBeDefined();
        expect(taxRateId, 'seeded "GST 18%" tax rate must exist').toBeDefined();
        expect(expenseCategoryId, 'seeded "Rent" expense category must exist').toBeDefined();
        // Case-only renames — same name, different casing, so any later
        // reversion by re-provisioning is unambiguous (the ON CONFLICT ...
        // lower(name) unique index treats them as the SAME row either way).
        const renameGroup = await request(app.server)
            .patch(`/api/v1/masters/ledger-groups/${ledgerGroupId}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId)
            .send({ name: 'sundry debtors' });
        expect(renameGroup.status, JSON.stringify(renameGroup.body)).toBe(200);
        const renameLedger = await request(app.server)
            .patch(`/api/v1/masters/ledgers/${ledgerId}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId)
            .send({ name: 'CASH' });
        expect(renameLedger.status, JSON.stringify(renameLedger.body)).toBe(200);
        const renameTaxRate = await request(app.server)
            .patch(`/api/v1/masters/tax-rates/${taxRateId}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId)
            .send({ name: 'gst 18%' });
        expect(renameTaxRate.status, JSON.stringify(renameTaxRate.body)).toBe(200);
        const renameExpenseCategory = await request(app.server)
            .patch(`/api/v1/masters/expense-categories/${expenseCategoryId}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', companyId)
            .send({ name: 'RENT' });
        expect(renameExpenseCategory.status, JSON.stringify(renameExpenseCategory.body)).toBe(200);
    });
    it('re-running provisionCompanyDefaults preserves the renamed casing on all four resources and writes no extra masters.updated audit row for any of them', async () => {
        // Sanity: exactly the ONE masters.updated row each rename PATCH above
        // wrote — establishes the baseline this test proves re-provisioning does
        // not add to.
        expect(await auditUpdatedCount('ledger_group', ledgerGroupId)).toBe(1);
        expect(await auditUpdatedCount('ledger', ledgerId)).toBe(1);
        expect(await auditUpdatedCount('tax_rate', taxRateId)).toBe(1);
        expect(await auditUpdatedCount('expense_category', expenseCategoryId)).toBe(1);
        const { pool } = await import('../../src/db/client.js');
        const { setSessionVars } = await import('../../src/modules/tenancy/tenancy.session.js');
        const mastersService = await import('../../src/modules/masters/masters.service.js');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await setSessionVars(client, { userId: partnerAdminUserId, scopeType: 'platform', companyId, partnerId: null, caFirmId: null });
            const counts = await mastersService.provisionCompanyDefaults(client, companyId, { userId: partnerAdminUserId });
            expect(counts).toEqual({ ledgerGroups: 26, ledgers: 29, taxRates: 10, expenseCategories: 25 });
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        // The user's casing must survive — this is the actual regression this
        // suite locks in (reviewer's finding 6).
        expect(await nameOf('ledger-groups', ledgerGroupId), 'system ledger group rename must survive re-provisioning').toBe('sundry debtors');
        expect(await nameOf('ledgers', ledgerId), 'system ledger rename must survive re-provisioning').toBe('CASH');
        expect(await nameOf('tax-rates', taxRateId), 'system tax rate rename must survive re-provisioning').toBe('gst 18%');
        expect(await nameOf('expense-categories', expenseCategoryId), 'system expense category rename must survive re-provisioning').toBe('RENT');
        // No repository silently wrote a masters.updated row for any of these —
        // ON CONFLICT ... DO NOTHING never calls auditMaster at all, so the count
        // must be unchanged from the baseline above.
        expect(await auditUpdatedCount('ledger_group', ledgerGroupId), 'no extra masters.updated row for the ledger group').toBe(1);
        expect(await auditUpdatedCount('ledger', ledgerId), 'no extra masters.updated row for the ledger').toBe(1);
        expect(await auditUpdatedCount('tax_rate', taxRateId), 'no extra masters.updated row for the tax rate').toBe(1);
        expect(await auditUpdatedCount('expense_category', expenseCategoryId), 'no extra masters.updated row for the expense category').toBe(1);
    });
});
//# sourceMappingURL=masters-t0301-provisioning.test.js.map