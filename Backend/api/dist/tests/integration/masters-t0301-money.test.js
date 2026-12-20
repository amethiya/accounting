import { readFileSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';
/**
 * T-0301 AC 11 — money/rate column precision. `information_schema.columns`
 * is the ground truth for what the migration actually created (not a
 * re-reading of the migration file's text), matching HANDOFF §9.7: money is
 * `NUMERIC(18,2)`, rates/quantities are `NUMERIC(18,4)`, never float. Also a
 * service-level round-trip proving no float drift on a value near each
 * type's precision ceiling — `decimal.js`/Postgres `NUMERIC`, never
 * `parseFloat`/`Number()`, end to end.
 */
let app;
let adminClient;
let demo;
let token;
beforeAll(async () => {
    const pg = await import('pg');
    adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
    await adminClient.connect();
    demo = await loadDemoIds(adminClient);
    const { buildApp } = await import('../../src/app.js');
    app = buildApp();
    await readyTestApp(app);
    token = await loginAs(app, 'super-admin');
}, 30_000);
afterAll(async () => {
    await app.close();
    await adminClient.end();
});
const MONEY_COLUMNS = [
    { table: 'ledgers', column: 'opening_balance', precision: 18, scale: 2 },
];
const RATE_COLUMNS = [
    { table: 'items', column: 'sale_rate', precision: 18, scale: 4 },
    { table: 'items', column: 'purchase_rate', precision: 18, scale: 4 },
    { table: 'items', column: 'opening_stock', precision: 18, scale: 4 },
    { table: 'items', column: 'opening_stock_rate', precision: 18, scale: 4 },
    { table: 'items', column: 'reorder_level', precision: 18, scale: 4 },
    { table: 'tax_rates', column: 'rate', precision: 18, scale: 4 },
    { table: 'tax_rates', column: 'cess_rate', precision: 18, scale: 4 },
];
describe('T-0301 AC 11 — information_schema.columns: numeric(18,2) for money, numeric(18,4) for rates/quantities', () => {
    it.each([...MONEY_COLUMNS, ...RATE_COLUMNS].map((c) => [`${c.table}.${c.column}`, c]))('%s', async (_label, spec) => {
        const res = await adminClient.query(`SELECT data_type, numeric_precision, numeric_scale FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`, [spec.table, spec.column]);
        expect(res.rows, `${spec.table}.${spec.column} not found`).toHaveLength(1);
        expect(res.rows[0].data_type).toBe('numeric');
        expect(res.rows[0].numeric_precision).toBe(spec.precision);
        expect(res.rows[0].numeric_scale).toBe(spec.scale);
    });
    it('no double precision, real, or float column exists on any of the eight masters tables', async () => {
        const tables = ['ledger_groups', 'ledgers', 'parties', 'items', 'bank_accounts', 'tax_rates', 'hsn_codes', 'expense_categories'];
        const res = await adminClient.query(`SELECT table_name, column_name, data_type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ANY($1) AND data_type IN ('double precision', 'real')`, [tables]);
        expect(res.rows, `found float column(s): ${JSON.stringify(res.rows)}`).toHaveLength(0);
    });
    it('parties has no opening_balance/opening_dr_cr columns — the control ledger is the single source of truth (2026-08-27 architect decision, T-0301 addendum)', async () => {
        const res = await adminClient.query(`SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'parties' AND column_name IN ('opening_balance', 'opening_dr_cr')`);
        expect(res.rows, `parties still has: ${JSON.stringify(res.rows)}`).toHaveLength(0);
    });
    it('migration 0006_masters.sql source contains no double precision/real/float TYPE (comments referencing the word are fine — the migration header itself says "never float", HANDOFF section 9.7)', () => {
        const sql = readFileSync(new URL('../../src/db/migrations/0006_masters.sql', import.meta.url), 'utf8');
        const sqlWithoutComments = sql
            .split('\n')
            .filter((line) => !line.trim().startsWith('--'))
            .join('\n');
        expect(/double precision|\breal\b|\bfloat\b/i.test(sqlWithoutComments)).toBe(false);
    });
});
describe('T-0301 — money/rate round-trip: no float drift near the precision ceiling', () => {
    it('ledgers.opening_balance (NUMERIC(18,2)) round-trips "1234567890123456.78" exactly', async () => {
        const value = '1234567890123456.78';
        const group = await request(app.server)
            .post('/api/v1/masters/ledger-groups')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ name: `Money Precision Group ${Date.now()}`, nature: 'asset' });
        expect(group.status).toBe(201);
        const created = await request(app.server)
            .post('/api/v1/masters/ledgers')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ name: `Money Precision Ledger ${Date.now()}`, groupId: group.body.id, openingBalance: value });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        expect(created.body.openingBalance).toBe(value);
        const fetched = await request(app.server)
            .get(`/api/v1/masters/ledgers/${created.body.id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
        expect(fetched.status).toBe(200);
        expect(fetched.body.openingBalance).toBe(value);
    });
    it('items.saleRate (NUMERIC(18,4)) round-trips "123456789012.3456" exactly', async () => {
        const value = '123456789012.3456';
        const created = await request(app.server)
            .post('/api/v1/masters/items')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send({ name: `Money Precision Item ${Date.now()}`, unit: 'PCS', hsnCode: '1234', saleRate: value });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        expect(created.body.saleRate).toBe(value);
        const fetched = await request(app.server)
            .get(`/api/v1/masters/items/${created.body.id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
        expect(fetched.status).toBe(200);
        expect(fetched.body.saleRate).toBe(value);
    });
});
/**
 * T-0301 addendum (2026-08-27, `architect`) — the control ledger is the
 * single source of truth for a party's opening balance; `parties.opening_
 * balance`/`opening_dr_cr` are removed from the schema (see AC 11's test
 * above), but `openingBalance`/`openingDrCr` STAY on `createPartyBody`,
 * `updatePartyBody` and `partyResponse` — the API surface does not change,
 * only the storage location. `reviewer` rejected the original ticket
 * because `createParty` wrote the value to both `parties` and the
 * auto-created control ledger while `updateParty` wrote only `parties`, so
 * the two diverged on the first edit. These are the exact reproductions the
 * addendum locks in: proven from the party side, from the ledger side, and
 * with no float/precision drift at the NUMERIC(18,2) ceiling.
 */
describe('T-0301 addendum (2026-08-27) — party opening balance lives on the control ledger, proven from both directions', () => {
    function createParty(body) {
        return request(app.server)
            .post('/api/v1/masters/parties')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send(body);
    }
    function patchParty(id, body) {
        return request(app.server)
            .patch(`/api/v1/masters/parties/${id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send(body);
    }
    function getLedger(id) {
        return request(app.server)
            .get(`/api/v1/masters/ledgers/${id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
    }
    function patchLedger(id, body) {
        return request(app.server)
            .patch(`/api/v1/masters/ledgers/${id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId)
            .send(body);
    }
    function getParty(id) {
        return request(app.server)
            .get(`/api/v1/masters/parties/${id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('X-Company-Id', demo.companyAId);
    }
    it('POST /masters/parties with openingBalance "5000.00" — party response AND GET /masters/ledgers/:controlLedgerId both "5000.00"', async () => {
        const created = await createParty({
            name: `Addendum Party Create ${Date.now()}`,
            partyType: 'customer',
            stateCode: '27',
            openingBalance: '5000.00',
        });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        expect(created.body.openingBalance).toBe('5000.00');
        expect(created.body.ledgerId).toBeTruthy();
        const ledger = await getLedger(created.body.ledgerId);
        expect(ledger.status).toBe(200);
        expect(ledger.body.openingBalance).toBe('5000.00');
    });
    it('PATCH /masters/parties/:id to "9999.00" — party response AND GET /masters/ledgers/:controlLedgerId both "9999.00" (the exact reproduction that failed review, locked in)', async () => {
        const created = await createParty({
            name: `Addendum Party Patch ${Date.now()}`,
            partyType: 'customer',
            stateCode: '27',
            openingBalance: '1000.00',
        });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        const patched = await patchParty(created.body.id, { openingBalance: '9999.00' });
        expect(patched.status, JSON.stringify(patched.body)).toBe(200);
        expect(patched.body.openingBalance).toBe('9999.00');
        const ledger = await getLedger(created.body.ledgerId);
        expect(ledger.status).toBe(200);
        expect(ledger.body.openingBalance).toBe('9999.00');
    });
    it('PATCH /masters/ledgers/:controlLedgerId to "1234.00" — GET /masters/parties/:id returns "1234.00" (one source, proven from the other direction)', async () => {
        const created = await createParty({
            name: `Addendum Party Ledger-Side Patch ${Date.now()}`,
            partyType: 'customer',
            stateCode: '27',
            openingBalance: '1000.00',
        });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        const ledgerPatched = await patchLedger(created.body.ledgerId, { openingBalance: '1234.00' });
        expect(ledgerPatched.status, JSON.stringify(ledgerPatched.body)).toBe(200);
        expect(ledgerPatched.body.openingBalance).toBe('1234.00');
        const party = await getParty(created.body.id);
        expect(party.status).toBe(200);
        expect(party.body.openingBalance).toBe('1234.00');
    });
    it('party openingBalance round-trips "1234567890123456.78" exactly through the party API (create + fetch), no float drift at the NUMERIC(18,2) ceiling', async () => {
        const value = '1234567890123456.78';
        const created = await createParty({
            name: `Addendum Party Precision ${Date.now()}`,
            partyType: 'customer',
            stateCode: '27',
            openingBalance: value,
        });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        expect(created.body.openingBalance).toBe(value);
        const fetched = await getParty(created.body.id);
        expect(fetched.status).toBe(200);
        expect(fetched.body.openingBalance).toBe(value);
        const ledger = await getLedger(created.body.ledgerId);
        expect(ledger.status).toBe(200);
        expect(ledger.body.openingBalance).toBe(value);
    });
});
//# sourceMappingURL=masters-t0301-money.test.js.map