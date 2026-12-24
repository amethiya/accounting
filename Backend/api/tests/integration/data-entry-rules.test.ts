import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness, TestCompany } from './helpers/specialist.js';
import { createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';

/** Details the server refuses or warns about, whichever screen or program sends them. */
let h: Harness;
let c: TestCompany;
let db: Client;

const GSTIN = '27AAPFU0939F1ZV';
const party = (over: object = {}) => ({ name: `Party ${Math.random()}`, partyType: 'customer', stateCode: '27', ...over });
const codesOf = (reply: { body: { error?: { fieldIssues?: Record<string, Array<{ code: string }>> } } }) =>
  Object.fromEntries(Object.entries(reply.body.error?.fieldIssues ?? {}).map(([field, issues]) => [field, issues[0]!.code]));

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
  db = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
}, 60_000);

afterAll(async () => {
  await db.end();
  await h.close();
});

describe('customers and suppliers', () => {
  it('refuses a PAN that is not the one inside the GSTIN, on a new party and on a change', async () => {
    expect(codesOf(await c.post('/masters/parties', party({ gstin: GSTIN, pan: 'ABCDE1234F' })))).toEqual({ pan: 'GSTIN_PAN_MISMATCH' });
    const saved = await c.ok(c.post('/masters/parties', party({ gstin: GSTIN, pan: 'AAPFU0939F' })));
    expect(codesOf(await c.patch(`/masters/parties/${saved.id}`, { pan: 'ABCDE1234F' }))).toEqual({ pan: 'GSTIN_PAN_MISMATCH' });
  });

  it('refuses a PIN code, phone or state that cannot be real, and allows a foreign postcode', async () => {
    expect(codesOf(await c.post('/masters/parties', party({ pincode: '12' })))).toEqual({ pincode: 'PINCODE_INVALID' });
    expect(codesOf(await c.post('/masters/parties', party({ phone: 'abc' })))).toEqual({ phone: 'PHONE_INVALID' });
    expect(Object.keys(codesOf(await c.post('/masters/parties', party({ stateCode: '77' }))))).toEqual(['stateCode']);
    expect((await c.post('/masters/parties', party({ stateCode: '96', pincode: 'SW1A 1AA' }))).status).toBe(201);
  });
});

describe('rates, items and bank accounts', () => {
  it('keeps GST rates between 0 and 100', async () => {
    for (const rate of ['-5', '100.01', '500']) expect((await c.post('/masters/tax-rates', { name: `Rate ${rate}`, rate })).status, rate).toBe(400);
    expect((await c.post('/masters/tax-rates', { name: 'Rate 40', rate: '40' })).status).toBe(201);
  });

  it('checks HSN length, unit and account number', async () => {
    const item = { name: 'Chair', itemType: 'goods', hsnCode: '9403', unit: 'NOS' };
    expect(Object.keys(codesOf(await c.post('/masters/items', { ...item, hsnCode: '12345' })))).toEqual(['hsnCode']);
    expect(codesOf(await c.post('/masters/items', { ...item, unit: '123' }))).toEqual({ unit: 'UNIT_INVALID' });
    expect(codesOf(await c.post('/masters/bank-accounts', { name: 'Bank', accountNumber: 'abc', ifsc: 'HDFC0000001' }))).toEqual({ accountNumber: 'ACCOUNT_NUMBER_INVALID' });
    expect((await c.ok(c.post('/masters/bank-accounts', { name: 'Bank', accountNumber: '5010 0012 3456', ifsc: 'HDFC0000001' }))).accountNumber).toBe('501000123456');
  });

  it('leaves rates, ledgers and bank accounts to the bookkeeper, while a customer login adds people', async () => {
    const { email } = await createScopedUser(db, { tag: 'client', roleSlug: 'portal-customer', scopeType: 'company', scopeId: c.id });
    const login = await request(h.app.server).post('/api/v1/auth/login').send({ email, password: FIXTURE_PASSWORD });
    const as = (path: string, body: object) =>
      request(h.app.server).post(`/api/v1/masters${path}`).set('Authorization', `Bearer ${(login.body as { accessToken: string }).accessToken}`).set('X-Company-Id', c.id).send(body);
    expect((await as('/tax-rates', { name: 'Mine', rate: '18' })).status).toBe(403);
    expect((await as('/bank-accounts', { name: 'Mine', accountNumber: '123456789012', ifsc: 'HDFC0000001' })).status).toBe(403);
    expect((await as('/parties', party())).status).toBe(201);
  });
});

describe('a large cash receipt', () => {
  it('is saved with a reminder once one person has paid the limit in a day', async () => {
    const buyer = await c.ok(c.post('/masters/parties', party()));
    const cash = await c.ledgerId('Cash');
    const receive = (amount: string, date = '2025-06-10') =>
      c.ok(c.post('/banking/receipts', { date, cashBankLedgerId: cash, instrument: 'cash', counterparty: { kind: 'party', partyId: buyer.id }, amount }));
    const warned = async (...args: [string, string?]) => ((await receive(...args)).warnings as Array<{ code: string }>).some((w) => w.code === 'BANKING_CASH_RECEIPT_LARGE');
    expect(await warned('199999')).toBe(false);
    expect(await warned('1')).toBe(true);
    expect(await warned('1000', '2025-06-11')).toBe(false);
    expect(await warned('250000', '2025-06-12')).toBe(true);
  });
});

describe('the company state', () => {
  it('asks first when bills are already posted', async () => {
    const own = await h.company([]);
    const profile = await own.ok(own.get(`/companies/${own.id}/profile`));
    const body = {
      name: profile.name, legalName: null, gstin: null, pan: null, addressLine1: 'MG Road', addressLine2: null, city: null, stateCode: '29', pincode: '560001', phone: '9876543210', email: 'a@b.in',
      financialYearStartMonth: 4, currency: 'INR', entityType: null,
    };
    await own.ok(own.put(`/companies/${own.id}/profile`, { ...body, gstin: GSTIN, stateCode: '27' }));
    const buyer = await own.ok(own.post('/masters/parties', party()));
    const itemId = await own.item('Chair');
    await own.ok(own.post('/sales/invoices', { date: '2025-06-10', customerId: buyer.id, placeOfSupply: '27', lines: [{ itemId, quantity: '1', rate: '100' }], post: true, confirmed: true }));
    expect((await own.put(`/companies/${own.id}/profile`, body)).body.error.reason).toBe('COMPANY_STATE_CHANGE_UNCONFIRMED');
    expect((await own.ok(own.put(`/companies/${own.id}/profile`, { ...body, confirmStateChange: true }))).stateCode).toBe('29');
  });
});
