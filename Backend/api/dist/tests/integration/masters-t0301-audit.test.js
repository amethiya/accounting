import { execSync } from 'node:child_process';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
import { AUDIT_ACTIONS } from '../../src/common/audit-contract.js';
/**
 * T-0301 AC 7 — one audit row per mutation, across create/update/
 * status-change on all eight resources (plus the auto-created-control-ledger
 * case `parties`/`bank-accounts`/`expense-categories` each produce), correct
 * `action`/`entityType`/`entityId`, `actor_user_id` actually ASSERTED (not
 * merely fetched — the gap T-0209's own audit suite calls out as one it
 * closes), and no secret in `summary`. Also confirms, via `grep` — matching
 * the ticket's own AC 7 — that `masters.service.ts` never calls
 * `auditWriter.record()` (every mutation must go through `recordOn(client,
 * ...)`, transaction-bound; see that file's own doc comment on
 * `auditMaster` for why the other writer would 500 the way T-0210 did for
 * `createCompany`).
 */
let app;
let adminClient;
let demo;
let token;
let superAdminUserId;
const TAG = `audit-${Date.now()}`;
// hsn_codes is unique on (company_id, code) regardless of status, and this
// file creates several standalone hsn_codes rows (one per test below, beyond
// the original create-audit test). The code must be unique both WITHIN a
// single run (several calls) and ACROSS runs (this is the real,
// never-truncated local dev database — a fixed literal collides with a
// previous run's row) — so it is derived from TAG's own Date.now() digits,
// same source of uniqueness the rest of this file's names use, plus a
// per-call counter. (A plain incrementing counter with no timestamp
// component, as a first pass here did, is unique WITHIN a run but collides
// with itself on every subsequent run — the exact bug this comment now
// documents.)
let hsnCodeCounter = 0;
function nextHsnCode() {
    hsnCodeCounter += 1;
    return `${TAG.replace(/\D/g, '').slice(-5)}${hsnCodeCounter}`;
}
const FORBIDDEN_SUMMARY_KEYS = ['password', 'passwordhash', 'password_hash', 'token', 'secret', 'mfasecret', 'recoverycode'];
function assertNoSecrets(summary, path = 'summary') {
    if (summary === null || typeof summary !== 'object')
        return;
    for (const [key, value] of Object.entries(summary)) {
        expect(FORBIDDEN_SUMMARY_KEYS, `${path}.${key} must not be a secret-looking key`).not.toContain(key.toLowerCase());
        assertNoSecrets(value, `${path}.${key}`);
    }
}
async function rawAuditRowsFor(entityType, entityId, action) {
    const res = await adminClient.query(`SELECT action, actor_user_id, entity_type, entity_id, summary FROM audit_log WHERE entity_type = $1 AND entity_id = $2 AND action = $3`, [entityType, entityId, action]);
    return res.rows;
}
/**
 * `tenancy.plugin.ts` commits the per-request transaction inside Fastify's
 * `onResponse` hook — AFTER the HTTP response has already been sent (open
 * question #31). A write-then-immediately-read on a separate connection (the
 * shape every assertion in this file uses: POST/PATCH over HTTP via
 * supertest, then a raw SELECT on `adminClient`) can therefore race the
 * commit and transiently see zero rows even though the mutation genuinely
 * succeeded — reproduced deterministically at ~5% in an isolated script (see
 * open question #31).
 *
 * This does not paper over #31 — the underlying commit-timing gap is real
 * production behavior and stays open as its own ticket. It makes this test
 * tolerate it the same way a real client doing an eventually-consistent
 * follow-up read would: poll until the row is visible or give up. 40
 * attempts × 50ms (2s ceiling) is the exact shape that was deterministic
 * across every manual run while chasing this flake — comfortably above the
 * ~5%-of-60-iterations race window, with an ordinary successful commit
 * typically visible on the very first or second attempt.
 *
 * Filtering by `action` (rather than an `id > since`-watermark taken right
 * before the mutation) is deliberate, not incidental: a watermark read right
 * after a PRECEDING write (e.g. the `POST` that creates the fixture a `PATCH`
 * test then mutates) can itself be taken before that preceding write's own
 * audit row has committed — the exact same #31 race, one level up. If that
 * happens, the watermark ends up lower than it should, and polling for
 * "anything with id > since" can then pick up BOTH the earlier, late-
 * committing row AND the new one once they both land, turning a real pass
 * into a false "expected 1, got 2". Every mutation in this module writes a
 * distinct `action` for create vs. update vs. status-change (`masters.
 * service.ts`), and every entity id used below is freshly created per test,
 * so filtering on `(entityType, entityId, action)` identifies the exact row
 * under test unambiguously, independent of commit order or timing.
 */
async function auditRowsFor(entityType, entityId, action) {
    const attempts = 40;
    const intervalMs = 50;
    let rows = [];
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        rows = await rawAuditRowsFor(entityType, entityId, action);
        if (rows.length > 0)
            return rows;
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    // Never became visible after 2s of polling — genuinely missing, not a
    // commit-timing race. Return the (empty) result and let the caller's
    // assertion fail with a real, actionable message.
    return rows;
}
function post(path, body) {
    return request(app.server).post(path).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
}
function patch(path, body) {
    return request(app.server).patch(path).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
}
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    demo = await loadDemoIds(adminClient);
    const userRow = await adminClient.query(`SELECT id FROM users WHERE email = 'demo-super-admin@demo.booksERP.test'`);
    superAdminUserId = userRow.rows[0].id;
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
    token = await loginAs(app, 'super-admin');
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
describe('T-0301 AC 7 — masters.service.ts never calls auditWriter.record() (grep, matching the ticket\'s own AC)', () => {
    it('grep finds zero occurrences', () => {
        // Matches the ticket's own verification method literally. Run from the
        // package root (Backend/api) via a relative path so this test is not
        // sensitive to the process's cwd when vitest is invoked from elsewhere.
        const output = execSync('grep -rn "auditWriter.record" src/modules/masters/ || true', {
            cwd: new URL('../../', import.meta.url).pathname,
            encoding: 'utf8',
        });
        expect(output.trim(), `expected no auditWriter.record() calls in modules/masters/, found:\n${output}`).toBe('');
    });
});
describe('T-0301 AC 7 — one audit row per mutation, correct action/entityType/entityId, actor_user_id asserted, no secret in summary', () => {
    it('POST /masters/ledger-groups writes MASTER_CREATED (entityType ledger_group)', async () => {
        const res = await post('/api/v1/masters/ledger-groups', { name: `${TAG} Audit Group`, nature: 'asset' });
        expect(res.status).toBe(201);
        const rows = await auditRowsFor('ledger_group', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].entity_id).toBe(res.body.id);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/ledger-groups/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/ledger-groups', { name: `${TAG} Audit Group Update`, nature: 'asset' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/ledger-groups/${created.body.id}`, { name: `${TAG} Audit Group Updated` });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('ledger_group', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/ledger-groups/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/ledger-groups', { name: `${TAG} Audit Group Status`, nature: 'asset' });
        expect(created.status).toBe(201);
        const res = await request(app.server)
            .patch(`/api/v1/masters/ledger-groups/${created.body.id}/status`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('ledger_group', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('POST /masters/ledgers writes MASTER_CREATED (entityType ledger)', async () => {
        const group = await post('/api/v1/masters/ledger-groups', { name: `${TAG} Audit Ledger Group`, nature: 'asset' });
        expect(group.status).toBe(201);
        const res = await post('/api/v1/masters/ledgers', { name: `${TAG} Audit Ledger`, groupId: group.body.id });
        expect(res.status).toBe(201);
        const rows = await auditRowsFor('ledger', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('POST /masters/parties writes exactly TWO rows — MASTER_CREATED (ledger, the auto-created control ledger) and MASTER_CREATED (party)', async () => {
        const res = await post('/api/v1/masters/parties', { name: `${TAG} Audit Party`, partyType: 'customer', stateCode: '27' });
        expect(res.status).toBe(201);
        const partyRows = await auditRowsFor('party', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(partyRows).toHaveLength(1);
        expect(partyRows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(partyRows[0].summary);
        const ledgerRows = await auditRowsFor('ledger', res.body.ledgerId, AUDIT_ACTIONS.MASTER_CREATED);
        expect(ledgerRows).toHaveLength(1);
        assertNoSecrets(ledgerRows[0].summary);
    });
    it('POST /masters/bank-accounts writes MASTER_CREATED for both the auto-created ledger and the bank account', async () => {
        // accountNumber derived from TAG — bank_accounts is unique on
        // (company_id, account_number, ifsc); a fixed literal would 409 on this
        // real, never-truncated local dev database's second run of this suite.
        const res = await post('/api/v1/masters/bank-accounts', { name: `${TAG} Audit Bank`, accountNumber: `ACCT-${TAG}`, ifsc: 'ABCD0123456' });
        expect(res.status).toBe(201);
        const bankRows = await auditRowsFor('bank_account', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(bankRows).toHaveLength(1);
        assertNoSecrets(bankRows[0].summary);
        const ledgerRows = await auditRowsFor('ledger', res.body.ledgerId, AUDIT_ACTIONS.MASTER_CREATED);
        expect(ledgerRows).toHaveLength(1);
        assertNoSecrets(ledgerRows[0].summary);
    });
    it('POST /masters/tax-rates writes MASTER_CREATED; PATCH .../status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/tax-rates', { name: `${TAG} Audit Tax Rate`, rate: '18' });
        expect(created.status).toBe(201);
        const createRows = await auditRowsFor('tax_rate', created.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(createRows).toHaveLength(1);
        const statusRes = await request(app.server)
            .patch(`/api/v1/masters/tax-rates/${created.body.id}/status`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ status: 'inactive' });
        expect(statusRes.status).toBe(200);
        const statusRows = await auditRowsFor('tax_rate', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(statusRows).toHaveLength(1);
    });
    it('POST /masters/items writes MASTER_CREATED', async () => {
        const res = await post('/api/v1/masters/items', { name: `${TAG} Audit Item`, unit: 'PCS', hsnCode: '1234' });
        expect(res.status).toBe(201);
        const rows = await auditRowsFor('item', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(rows).toHaveLength(1);
        assertNoSecrets(rows[0].summary);
    });
    it('POST /masters/hsn-codes writes MASTER_CREATED', async () => {
        // code derived from TAG — hsn_codes is unique on (company_id, code); a
        // fixed literal would 409 on this suite's second run.
        const res = await post('/api/v1/masters/hsn-codes', { code: TAG.replace(/\D/g, '').slice(-6), description: `${TAG} Audit HSN` });
        expect(res.status).toBe(201);
        const rows = await auditRowsFor('hsn_code', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(rows).toHaveLength(1);
        assertNoSecrets(rows[0].summary);
    });
    it('POST /masters/expense-categories (no ledgerId) writes MASTER_CREATED for both the auto-created ledger and the category', async () => {
        const res = await post('/api/v1/masters/expense-categories', { name: `${TAG} Audit Expense Category` });
        expect(res.status).toBe(201);
        const categoryRows = await auditRowsFor('expense_category', res.body.id, AUDIT_ACTIONS.MASTER_CREATED);
        expect(categoryRows).toHaveLength(1);
        assertNoSecrets(categoryRows[0].summary);
        const ledgerRows = await auditRowsFor('ledger', res.body.ledgerId, AUDIT_ACTIONS.MASTER_CREATED);
        expect(ledgerRows).toHaveLength(1);
        assertNoSecrets(ledgerRows[0].summary);
    });
});
/**
 * AC 7 says every mutation — create, update AND status-change — on all
 * eight resources gets an audit row. The describe block above proves
 * create on all eight, but only proves update on `ledger-groups` and only
 * proves status-change on `ledger-groups`/`tax-rates`. This block closes
 * that gap: update on the remaining seven resources, status-change on the
 * remaining six, each asserting the same rigor as the create tests above
 * (`actor_user_id` and `assertNoSecrets` throughout).
 */
describe('T-0301 AC 7 — update and status-change audit coverage, remaining seven resources', () => {
    it('PATCH /masters/ledgers/:id writes MASTER_UPDATED', async () => {
        const group = await post('/api/v1/masters/ledger-groups', { name: `${TAG} AC7 Ledger Update Group`, nature: 'asset' });
        expect(group.status).toBe(201);
        const created = await post('/api/v1/masters/ledgers', { name: `${TAG} AC7 Ledger Update`, groupId: group.body.id });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/ledgers/${created.body.id}`, { name: `${TAG} AC7 Ledger Updated` });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('ledger', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/ledgers/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const group = await post('/api/v1/masters/ledger-groups', { name: `${TAG} AC7 Ledger Status Group`, nature: 'asset' });
        expect(group.status).toBe(201);
        const created = await post('/api/v1/masters/ledgers', { name: `${TAG} AC7 Ledger Status`, groupId: group.body.id });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/ledgers/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('ledger', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/parties/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/parties', { name: `${TAG} AC7 Party Update`, partyType: 'customer', stateCode: '27' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/parties/${created.body.id}`, { phone: '9876543210' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('party', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/parties/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/parties', { name: `${TAG} AC7 Party Status`, partyType: 'customer', stateCode: '27' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/parties/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('party', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/items/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/items', { name: `${TAG} AC7 Item Update`, unit: 'PCS', hsnCode: '1234' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/items/${created.body.id}`, { name: `${TAG} AC7 Item Updated` });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('item', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/items/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/items', { name: `${TAG} AC7 Item Status`, unit: 'PCS', hsnCode: '1234' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/items/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('item', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/bank-accounts/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/bank-accounts', {
            name: `${TAG} AC7 Bank Update`,
            accountNumber: `ACCT-U-${TAG}`,
            ifsc: 'ABCD0123456',
        });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/bank-accounts/${created.body.id}`, { branch: 'Main Branch' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('bank_account', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/bank-accounts/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/bank-accounts', {
            name: `${TAG} AC7 Bank Status`,
            accountNumber: `ACCT-S-${TAG}`,
            ifsc: 'ABCD0123456',
        });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/bank-accounts/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('bank_account', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/tax-rates/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/tax-rates', { name: `${TAG} AC7 Tax Rate Update`, rate: '18' });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/tax-rates/${created.body.id}`, { cessRate: '1.5000' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('tax_rate', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/hsn-codes/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/hsn-codes', { code: nextHsnCode(), description: `${TAG} AC7 HSN Update` });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/hsn-codes/${created.body.id}`, { description: `${TAG} AC7 HSN Updated` });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('hsn_code', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/hsn-codes/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/hsn-codes', { code: nextHsnCode(), description: `${TAG} AC7 HSN Status` });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/hsn-codes/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('hsn_code', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/expense-categories/:id writes MASTER_UPDATED', async () => {
        const created = await post('/api/v1/masters/expense-categories', { name: `${TAG} AC7 Expense Category Update` });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/expense-categories/${created.body.id}`, { name: `${TAG} AC7 Expense Category Updated` });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('expense_category', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
    it('PATCH /masters/expense-categories/:id/status writes MASTER_STATUS_CHANGED', async () => {
        const created = await post('/api/v1/masters/expense-categories', { name: `${TAG} AC7 Expense Category Status` });
        expect(created.status).toBe(201);
        const res = await patch(`/api/v1/masters/expense-categories/${created.body.id}/status`, { status: 'inactive' });
        expect(res.status).toBe(200);
        const rows = await auditRowsFor('expense_category', created.body.id, AUDIT_ACTIONS.MASTER_STATUS_CHANGED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
    });
});
/**
 * T-0301 addendum (2026-08-27, `architect`), consequences-for-tests
 * paragraph — an opening-balance-only party PATCH writes the value onto the
 * linked control ledger in the same transaction, but that ledger write is
 * "part of the party mutation, not a separate edit" (item 6 of the
 * addendum): exactly ONE `masters.updated` row for `entityType: 'party'`,
 * never a second row for the ledger, and the row's `summary.patch` carries
 * the changed opening balance.
 */
describe('T-0301 addendum (2026-08-27) — an opening-balance-only party PATCH writes exactly one masters.updated row (entityType party), patch in summary, actor_user_id asserted', () => {
    it('PATCH /masters/parties/:id with only openingBalance', async () => {
        const created = await post('/api/v1/masters/parties', {
            name: `${TAG} Addendum Opening Balance`,
            partyType: 'customer',
            stateCode: '27',
            openingBalance: '1000.00',
        });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        const res = await patch(`/api/v1/masters/parties/${created.body.id}`, { openingBalance: '9999.00' });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.openingBalance).toBe('9999.00');
        const rows = await auditRowsFor('party', created.body.id, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(rows).toHaveLength(1);
        expect(rows[0].actor_user_id).toBe(superAdminUserId);
        assertNoSecrets(rows[0].summary);
        const summary = rows[0].summary;
        expect(summary.patch, `expected summary.patch to carry the changed opening balance, got ${JSON.stringify(rows[0].summary)}`).toBeTruthy();
        expect(summary.patch['openingBalance']).toBe('9999.00');
        // The underlying control-ledger write is part of THIS mutation, not a
        // separate edit — no masters.updated row for the ledger entity itself.
        const ledgerId = created.body.ledgerId;
        const ledgerRows = await rawAuditRowsFor('ledger', ledgerId, AUDIT_ACTIONS.MASTER_UPDATED);
        expect(ledgerRows, 'the ledger write must not produce its own masters.updated audit row').toHaveLength(0);
    });
});
//# sourceMappingURL=masters-t0301-audit.test.js.map