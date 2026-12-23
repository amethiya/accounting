import type { TdsDepositView, TdsEntryResult, TdsPendingResponse, TdsSummaryView } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomInt, randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { loadDemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-4901 - tax deducted (TDS) and collected (TCS), end to end over HTTP against the seeded database.
 * Every run makes its own parties and documents, so it can run again on the same database.
 */

const LEGAL_FEES = '1027'; // 10%, once a party passes 50,000 in the year
const CONTRACT_PERSON = '1023'; // contract work by an individual
const SCRAP = '1073'; // TCS 2% on the invoice value with GST
const Q2 = 'taxYear=2026&quarter=Q2';
const DAY = '2026-09-20';

let app: FastifyInstance;
let db: Client;
let company: string;
let owner: string;
let supplier: string;
let expenses: string[];
let cash: string;

const letters = (n: number): string => Array.from({ length: n }, () => String.fromCharCode(65 + randomInt(26))).join('');
/** The fourth letter says who holds the PAN: F is a firm, P a person. */
const panOf = (holder: 'F' | 'P'): string => `${letters(3)}${holder}${letters(1)}${randomInt(1000, 10000)}${letters(1)}`;

async function api(method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object, token = owner, companyId = company) {
  const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
  return body ? req.send(body) : req;
}
const reasonOf = (res: request.Response): unknown => (res.body as { error?: { reason?: string } }).error?.reason;

async function newParty(partyType: 'supplier' | 'customer', pan?: string): Promise<string> {
  const res = await api('post', '/masters/parties', { name: `TDS test ${randomUUID().slice(0, 8)}`, partyType, stateCode: '27', ...(pan ? { pan } : {}) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { id: string }).id;
}

const entryBody = (over: object = {}) => ({
  clientRef: randomUUID(), kind: 'tds', partyId: supplier, sectionCode: LEGAL_FEES, sourceType: 'manual', deductionDate: DAY, base: '1000.00', post: true, ...over,
});
const record = (over: object = {}, token?: string) => api('post', '/tds/entries', entryBody(over), token);
async function recorded(over: object = {}): Promise<TdsEntryResult> {
  const res = await record(over);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as TdsEntryResult;
}
const deposit = (entryIds: string[], over: object = {}) =>
  api('post', '/tds/deposits', { clientRef: randomUUID(), kind: 'tds', entryIds, depositDate: '2026-10-05', bankLedgerId: cash, interest: '0', fee: '0', post: true, ...over });
async function pendingOf(partyId: string, kind = 'tds') {
  const res = await api('get', `/tds/pending?kind=${kind}&${Q2}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as TdsPendingResponse).items.filter((i) => i.partyId === partyId);
}

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.default.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  company = (await loadDemoIds(db)).companyAId;
  const { buildApp } = await import('../../src/app.js');
  app = await readyTestApp(buildApp());
  owner = await loginAs(app, 'ca-owner');
  cash = (await db.query<{ id: string }>(`SELECT id FROM ledgers WHERE company_id = $1 AND name = 'Cash'`, [company])).rows[0]!.id;
  const category = (await db.query<{ id: string }>(`SELECT id FROM expense_categories WHERE company_id = $1 AND status = 'active' LIMIT 1`, [company])).rows[0]!.id;

  supplier = await newParty('supplier', panOf('F'));
  expect((await api('put', `/tds/parties/${supplier}`, { kind: 'tds', sectionCode: LEGAL_FEES })).status).toBe(204);
  expenses = [];
  for (const date of ['2026-09-10', '2026-09-15']) {
    const res = await api('post', '/expenses', { date, paymentMode: 'payable', partyId: supplier, lines: [{ categoryId: category, amount: '30000.00' }], post: true, confirmed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const body = res.body as { id?: string; expense?: { id: string } };
    expenses.push(body.expense?.id ?? body.id!);
    // The first 30,000 is under the yearly limit; the second takes the party over it, and then both are taxed.
    expect(await pendingOf(supplier)).toHaveLength(date === '2026-09-10' ? 0 : 2);
  }
}, 60_000);

afterAll(async () => {
  await app?.close();
  await db?.end();
});

describe('T-4901 what is due', () => {
  it('taxes both expenses from the day the yearly limit was passed', async () => {
    for (const row of await pendingOf(supplier)) expect(row).toMatchObject({ base: '30000.00', tax: '3000.00', rateReason: 'standard', liableOn: '2026-09-15' });
  });

  it('refuses contract work for a person when the PAN belongs to a firm, and a TCS code for TDS', async () => {
    expect(reasonOf(await api('put', `/tds/parties/${supplier}`, { kind: 'tds', sectionCode: CONTRACT_PERSON }))).toBe('TDS_SECTION_PAYEE_MISMATCH');
    expect(reasonOf(await api('put', `/tds/parties/${supplier}`, { kind: 'tds', sectionCode: SCRAP }))).toBe('TDS_SECTION_INVALID');
  });

  it('leaves out a document marked as no tax, and brings it back', async () => {
    const doc = { kind: 'tds', sourceType: 'expense', sourceId: expenses[1] };
    expect((await api('post', '/tds/exclusions', { ...doc, reason: 'declaration' })).status).toBe(204);
    // Without it the party is back under the limit, so the other one is not taxed either.
    expect(await pendingOf(supplier)).toHaveLength(0);
    expect((await api('delete', `/tds/exclusions/tds/expense/${expenses[1]}`)).status).toBe(204);
    expect(await pendingOf(supplier)).toHaveLength(2);
  });
});

describe('T-4901 recording tax', () => {
  it('sets the tax against the bill, locks the bill, and undoes both on cancel', async () => {
    const doc = { sourceType: 'expense', sourceId: expenses[0], base: '30000.00' };
    expect(reasonOf(await record({ ...doc, base: '30000.01' }))).toBe('TDS_BASE_EXCEEDS_DOCUMENT');
    const { entry, matchedToBill } = await recorded(doc);
    expect(matchedToBill).toBe(true);
    expect(entry).toMatchObject({ tax: '3000.00', state: 'recorded', unmatched: false, depositDueOn: '2026-10-07' });
    expect(await pendingOf(supplier)).toHaveLength(1);
    const { rows } = await db.query<{ version: number }>('SELECT version FROM expenses WHERE id = $1', [expenses[0]]);
    const voided = await api('post', `/expenses/${expenses[0]}/void`, { expectedVersion: rows[0]!.version, reason: 'should be refused' });
    expect(['TDS_SOURCE_HAS_ENTRY', 'BANKING_TARGET_HAS_ALLOCATIONS']).toContain(reasonOf(voided));

    const cancelled = await api('post', `/tds/entries/${entry.id}/cancel`, { reason: 'wrong bill' });
    expect((cancelled.body as TdsEntryResult).entry.state).toBe('cancelled');
    expect(await pendingOf(supplier)).toHaveLength(2);
  });

  it('records once when the same form is sent again', async () => {
    const clientRef = randomUUID();
    const first = await recorded({ clientRef });
    expect((await recorded({ clientRef })).entry.id).toBe(first.entry.id);
  });

  it('records a document once when four people press the button together', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => record({ sourceType: 'expense', sourceId: expenses[1], base: '30000.00' })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 422, 422, 422]);
  });

  it('charges the higher rate without a PAN', async () => {
    const { entry } = await recorded({ partyId: await newParty('supplier') });
    expect(entry).toMatchObject({ rate: '20.0000', rateReason: 'no_pan', tax: '200.00' });
    const tcs = await recorded({ kind: 'tcs', sectionCode: SCRAP, partyId: await newParty('customer') });
    expect(tcs.entry).toMatchObject({ rate: '5.0000', rateReason: 'no_pan', tax: '50.00' });
  });

  it('accepts a certificate only for a lower rate', async () => {
    expect((await recorded({ certificate: { number: 'C1', rate: '2' } })).entry).toMatchObject({ rateReason: 'lower_certificate', tax: '20.00' });
    expect(reasonOf(await record({ certificate: { number: 'C1', rate: '12' } }))).toBe('TDS_CERTIFICATE_RATE_INVALID');
  });

  it('refuses dates before the 2025 Act and in the future', async () => {
    expect(reasonOf(await record({ deductionDate: '2026-03-31' }))).toBe('TDS_DATE_INVALID');
    expect(reasonOf(await record({ deductionDate: '2099-01-01' }))).toBe('TDS_DATE_INVALID');
  });

  it('keeps every voucher balanced', async () => {
    const { rows } = await db.query(`SELECT voucher_id FROM voucher_lines WHERE company_id = $1 GROUP BY voucher_id HAVING sum(debit) <> sum(credit)`, [company]);
    expect(rows).toEqual([]);
  });
});

describe('T-4901 paying the government', () => {
  it('pays an entry once, protects it while paid, and releases it on cancel', async () => {
    const { entry } = await recorded({ base: '5000.00' });
    expect(reasonOf(await deposit([entry.id], { depositDate: '2026-09-01' }))).toBe('TDS_DEPOSIT_DATE_INVALID');
    const paid = await deposit([entry.id], { interest: '15.00' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    const d = paid.body as TdsDepositView;
    expect(d).toMatchObject({ tax: '500.00', interest: '15.00', total: '515.00', state: 'paid' });

    expect(reasonOf(await deposit([entry.id]))).toBe('TDS_DEPOSIT_ENTRIES_INVALID');
    expect(reasonOf(await api('post', `/tds/entries/${entry.id}/cancel`, { reason: 'too late' }))).toBe('TDS_ENTRY_IN_DEPOSIT');
    const challan = await api('put', `/tds/deposits/${d.id}/challan`, { bsrCode: '1234567', challanSerial: '42' });
    expect(challan.body).toMatchObject({ bsrCode: '1234567', challanSerial: '42' });

    expect((await api('post', `/tds/deposits/${d.id}/cancel`, { reason: 'bank refused it' })).body).toMatchObject({ state: 'cancelled' });
    expect((await deposit([entry.id])).status).toBe(201);
  });

  it('does not pay a draft', async () => {
    const { entry } = await recorded({ post: false });
    expect(entry.state).toBe('draft');
    expect(reasonOf(await deposit([entry.id]))).toBe('TDS_DEPOSIT_ENTRIES_INVALID');
  });

  it('adds up the quarter: tax is what was paid plus what is owed', async () => {
    const s = (await api('get', `/tds/summary?kind=tds&${Q2}`)).body as TdsSummaryView;
    const paise = (v: string): number => Math.round(Number(v) * 100);
    expect(s).toMatchObject({ form: '140', returnDueOn: '2026-10-31' });
    expect(paise(s.deposited) + paise(s.owed)).toBe(paise(s.tax));
    expect(s.months.reduce((n, m) => n + paise(m.tax), 0)).toBe(paise(s.tax));
  });
});

describe('T-4901 working file and access', () => {
  it('downloads only after confirming', async () => {
    expect(reasonOf(await api('get', `/tds/export?kind=tds&${Q2}`))).toBe('TDS_EXPORT_CONFIRM_REQUIRED');
    const res = await api('get', `/tds/export?kind=tds&${Q2}&confirmed=true`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
  });

  it('lets an auditor read but not record', async () => {
    const auditor = await loginAs(app, 'auditor');
    expect((await api('get', `/tds/summary?kind=tds&${Q2}`, undefined, auditor)).status).toBe(200);
    expect((await record({}, auditor)).status).toBe(403);
  });

  it('never shows or changes another company', async () => {
    const { entry } = await recorded();
    const other = (await db.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company D'`)).rows[0]!.id;
    const otherOwner = await loginAs(app, 'd-owner');
    const list = await api('get', `/tds/entries?kind=tds&${Q2}`, undefined, otherOwner, other);
    expect(list.status).toBe(200);
    expect((list.body as { items: { id: string }[] }).items.map((i) => i.id)).not.toContain(entry.id);
    expect(reasonOf(await api('post', `/tds/entries/${entry.id}/cancel`, { reason: 'not mine' }, otherOwner, other))).toBe('TDS_ENTRY_NOT_FOUND');
    expect(reasonOf(await api('post', '/tds/entries', entryBody(), otherOwner, other))).toBe('TDS_PARTY_INVALID');
  });
});
