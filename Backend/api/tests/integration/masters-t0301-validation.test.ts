import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { accountNumberFor } from './helpers/account-number.js';
import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-0301 AC 12/13 — format-only validation: malformed GSTIN/PAN/IFSC
 * rejected; a valid-FORMAT GSTIN with a wrong checksum accepted (no
 * checksum rule was invented, per HANDOFF §9.9); the GSTIN/stateCode
 * structural-agreement rule (naming both fields); HSN 4/6/8-digit and SAC
 * 6-digit rules on the `hsn-codes` library; and `items.hsnCode` required for
 * `itemType = 'goods'`, rejected for `'service'`.
 */

let app: FastifyInstance;
let demo: DemoIds;
let token: string;

beforeAll(async () => {
  const pg = await import('pg');
  const adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);
  await adminClient.end();

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  token = await loginAs(app, 'super-admin');
}, 30_000);

afterAll(async () => {
  await app.close();
});

function post(path: string, body: Record<string, unknown>) {
  return request(app.server).post(path).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
}

const TAG = `val-${Date.now()}`;

describe('T-0301 AC 12 — GSTIN format', () => {
  it('a malformed GSTIN is rejected 400 VALIDATION_FAILED', async () => {
    const res = await post('/api/v1/masters/parties', { name: `${TAG} Malformed GSTIN Party`, partyType: 'customer', stateCode: '27', gstin: 'not-a-gstin' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('a valid-FORMAT GSTIN with a wrong/nonsense checksum is ACCEPTED (no checksum rule invented)', async () => {
    // "27AAAAA0000A1Z5" matches the 15-char pattern exactly but carries no
    // real GSTN checksum — HANDOFF §9.9 forbids inventing one.
    const res = await post('/api/v1/masters/parties', {
      name: `${TAG} Wrong Checksum GSTIN Party`,
      partyType: 'customer',
      stateCode: '27',
      gstin: '27AAAAA0000A1Z5',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.gstin).toBe('27AAAAA0000A1Z5');
  });

  it('a GSTIN whose first two characters disagree with stateCode is 400, naming BOTH fields', async () => {
    const res = await post('/api/v1/masters/parties', {
      name: `${TAG} GSTIN State Mismatch Party`,
      partyType: 'customer',
      stateCode: '09',
      gstin: '27AAAAA0000A1Z5',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(res.body.error.fields ?? {})).toEqual(expect.arrayContaining(['gstin', 'stateCode']));
  });

  it('a GSTIN whose first two characters DO agree with stateCode is accepted (positive control)', async () => {
    const res = await post('/api/v1/masters/parties', {
      name: `${TAG} GSTIN State Match Party`,
      partyType: 'customer',
      stateCode: '27',
      gstin: '27AAAAA0000A1Z5',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  });
});

describe('T-0301 — partyType is required on POST /masters/parties (no default)', () => {
  it('a party POST with no partyType is 400 VALIDATION_FAILED, naming partyType', async () => {
    const res = await post('/api/v1/masters/parties', { name: `${TAG} No PartyType`, stateCode: '27' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(res.body.error.fields ?? {})).toContain('partyType');
  });
});

describe('T-0301 AC 12 — PAN format', () => {
  it('a malformed PAN is rejected 400 VALIDATION_FAILED', async () => {
    const res = await post('/api/v1/masters/parties', { name: `${TAG} Malformed PAN Party`, partyType: 'customer', stateCode: '27', pan: '1234567890' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('a valid-format PAN is accepted (no checksum rule invented)', async () => {
    const res = await post('/api/v1/masters/parties', { name: `${TAG} Valid PAN Party`, partyType: 'customer', stateCode: '27', pan: 'ABCDE1234F' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.pan).toBe('ABCDE1234F');
  });
});

describe('T-0301 AC 12 — IFSC format', () => {
  it('a malformed IFSC is rejected 400 VALIDATION_FAILED', async () => {
    const res = await post('/api/v1/masters/bank-accounts', {
      name: `${TAG} Malformed IFSC Bank`,
      accountNumber: '1112223334',
      ifsc: '1234567890',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('a valid-format IFSC (4 letters, a zero, 6 alphanumerics) is accepted', async () => {
    // accountNumber derived from TAG — bank_accounts is unique on
    // (company_id, account_number, ifsc); a fixed literal would 409 on this
    // real, never-truncated local dev database's second run of this suite.
    const res = await post('/api/v1/masters/bank-accounts', {
      name: `${TAG} Valid IFSC Bank`,
      accountNumber: accountNumberFor(TAG),
      ifsc: 'HDFC0001234',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.ifsc).toBe('HDFC0001234');
  });
});

/**
 * `hsn_codes` is unique on `(company_id, code)` — NOT `(company_id, kind,
 * code)` — so this loop's codes must be unique across every case here (and
 * across every other test file/run that has ever created an hsn-codes row
 * in Demo Company A on this local, never-truncated dev database), not just
 * unique per digit-length. `uniqueDigits(length, caseIndex)` builds a
 * fresh, effectively-collision-free numeric string of EXACTLY `length`
 * digits per call.
 */
let hsnUniqueCounter = 0;
function uniqueDigits(length: number): string {
  hsnUniqueCounter += 1;
  const source = `${Date.now()}${hsnUniqueCounter}`;
  return source.slice(-length).padStart(length, '1');
}

describe('T-0301 AC 13 — HSN 4/6/8-digit, SAC 6-digit rules (hsn-codes library)', () => {
  it.each([
    ['hsn', 3, false],
    ['hsn', 4, true],
    ['hsn', 5, false],
    ['hsn', 6, true],
    ['hsn', 7, false],
    ['hsn', 8, true],
    ['hsn', 9, false],
    ['sac', 4, false],
    ['sac', 5, false],
    ['sac', 6, true],
    ['sac', 7, false],
  ] as const)('kind=%s, code length=%s -> accepted=%s', async (kind, length, accepted) => {
    const code = uniqueDigits(length);
    const res = await post('/api/v1/masters/hsn-codes', { code, kind, description: `${TAG} ${kind} ${length}` });
    if (accepted) {
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    } else {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });
});

describe('T-0301 — items.hsnCode required for itemType=goods, a SAC or nothing for itemType=service', () => {
  it('goods item with NO hsnCode is 400 VALIDATION_FAILED', async () => {
    const res = await post('/api/v1/masters/items', { name: `${TAG} Goods No HSN`, unit: 'PCS', itemType: 'goods' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(res.body.error.fields ?? {})).toContain('hsnCode');
  });

  it('goods item WITH hsnCode succeeds (positive control)', async () => {
    const res = await post('/api/v1/masters/items', { name: `${TAG} Goods With HSN`, unit: 'PCS', itemType: 'goods', hsnCode: '1234' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  });

  it('service item WITH hsnCode is 400 VALIDATION_FAILED (a service carries a SAC, not an HSN)', async () => {
    const res = await post('/api/v1/masters/items', { name: `${TAG} Service With HSN`, unit: 'PCS', itemType: 'service', hsnCode: '1234' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(res.body.error.fields ?? {})).toContain('hsnCode');
  });

  it('service item keeps its SAC code', async () => {
    const res = await post('/api/v1/masters/items', { name: `${TAG} Service With SAC`, unit: 'OTH', itemType: 'service', hsnCode: '998311' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.hsnCode).toBe('998311');
  });

  it('service item with NO hsnCode succeeds (positive control)', async () => {
    const res = await post('/api/v1/masters/items', { name: `${TAG} Service No HSN`, unit: 'PCS', itemType: 'service' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  });
});
