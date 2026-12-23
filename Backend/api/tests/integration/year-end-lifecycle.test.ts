import { itrPackInfo, practiceYearEndResponse, yearEndOverview, type YearEndOverview } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-2001 to T-2006 against the seeded database: read the closing checklist, close a year, prove what closing did
 * (journal, lock, carry-forward, ITR working papers, practice board), then reopen it. The file leaves the year open again.
 */
const FY = '2025-26';
const MARKER = `year-end test ${Date.now()}`;
const REASON = `Reopened by the automated test ${MARKER}`;

let app: FastifyInstance;
let demo: DemoIds;
let manager: string;
let owner: string;
let fyId: string;
let overview: YearEndOverview;

const call = (method: 'get' | 'post' | 'patch', path: string, token = manager) =>
  request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId);
const year = () => `/accounting/financial-years/${fyId}`;
const reason = (res: { body: unknown }): string | undefined => (res.body as { error?: { reason?: string } }).error?.reason;

async function readOverview(): Promise<YearEndOverview> {
  const res = await call('get', `${year()}/year-end`);
  expect(res.status).toBe(200);
  return yearEndOverview.parse(res.body);
}

function closeBody(o: YearEndOverview): Record<string, unknown> {
  return {
    acknowledgeWarnings: [...new Set(o.checks.filter((c) => c.severity === 'warning').map((c) => c.code))],
    expectedLockedThrough: o.lock.current,
    note: MARKER,
    ...(o.target.mode === 'capital_single' || o.target.mode === 'capital_split'
      ? { appropriation: o.target.suggestion.map((s) => ({ ledgerId: s.ledgerId, sharePercent: s.sharePercent })) }
      : {}),
  };
}

beforeAll(async () => {
  const pg = await import('pg');
  const admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  demo = await loadDemoIds(admin);
  await admin.end();

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  manager = await loginAs(app, 'ca-manager');
  owner = await loginAs(app, 'business-owner');

  const years = await call('get', '/accounting/financial-years');
  const row = (years.body as { id: string; label: string }[]).find((y) => y.label === FY);
  if (!row) throw new Error(`Demo Company A has no financial year ${FY}; run db:seed first.`);
  fyId = row.id;
  overview = await readOverview();
  if (overview.status !== 'open' || !overview.canClose) {
    throw new Error(`${FY} of Demo Company A cannot be closed: ${JSON.stringify(overview.checks.filter((c) => c.severity === 'blocker'))}`);
  }
}, 60_000);

afterAll(async () => {
  if (fyId && (await readOverview()).status === 'closed') await call('post', `${year()}/reopen`).send({ reason: REASON });
  await app.close();
}, 30_000);

describe('before closing', () => {
  it('lists blockers first, then warnings, then information', () => {
    const order = { blocker: 0, warning: 1, info: 2 };
    const seen = overview.checks.map((c) => order[c.severity]);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('refuses a client whose books an accounting firm manages', async () => {
    const seen = await call('get', `${year()}/year-end`, owner);
    expect(yearEndOverview.parse(seen.body).practiceControlled).toBe(true);
    const res = await call('post', `${year()}/close`, owner).send(closeBody(overview));
    expect(res.status).toBe(403);
    expect(reason(res)).toBe('REVIEW_PRACTICE_CONTROLLED');
  });

  it('refuses a period lock that is not the one the user saw', async () => {
    const res = await call('post', `${year()}/close`).send({ ...closeBody(overview), expectedLockedThrough: '2001-03-31' });
    expect(res.status).toBe(409);
    expect(reason(res)).toBe('ACCOUNTING_LOCK_CHANGED');
  });

  it('refuses to close while a warning is not ticked', async () => {
    const warnings = overview.checks.filter((c) => c.severity === 'warning');
    if (warnings.length === 0) return;
    const res = await call('post', `${year()}/close`).send({ ...closeBody(overview), acknowledgeWarnings: [] });
    expect(res.status).toBe(409);
    expect(reason(res)).toBe('YEAR_END_WARNINGS_NOT_ACKNOWLEDGED');
  });

  it('refuses to reopen a year that is open, and an unknown year', async () => {
    expect(reason(await call('post', `${year()}/reopen`).send({ reason: REASON }))).toBe('YEAR_END_NOT_CLOSED');
    const unknown = await call('get', '/accounting/financial-years/00000000-0000-4000-8000-000000000000/year-end');
    expect(unknown.status).toBe(404);
  });

  it('marks the ITR working papers provisional', async () => {
    const res = await call('get', `/reports/itr-pack?financialYearId=${fyId}`);
    expect(res.status).toBe(200);
    const info = itrPackInfo.parse(res.body);
    expect(info.provisional).toBe(true);
    expect(info.assessmentYear).toBe('2026-27');
    expect(info.sections[0]).toMatchObject({ key: 'cover', available: true });
  });
});

describe('closing', () => {
  let closed: YearEndOverview;

  it('closes the year, posts a balanced journal for the profit and locks the books', async () => {
    const res = await call('post', `${year()}/close`).send(closeBody(overview));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    closed = yearEndOverview.parse(res.body);
    expect(closed.status).toBe('closed');
    expect(closed.closing?.note).toBe(MARKER);
    expect(closed.closing?.netProfit).toBe(overview.result?.netProfit);
    expect(closed.closing?.lockAfterClose).toBe('2026-03-31');

    if (overview.result?.kind === 'nil') {
      expect(closed.closing?.transferVoucherId).toBeNull();
      return;
    }
    const voucher = await call('get', `/accounting/vouchers/${closed.closing?.transferVoucherId ?? ''}`);
    expect(voucher.status).toBe(200);
    const { date, lines } = voucher.body as { date: string; lines: { debit: string; credit: string }[] };
    expect(date).toBe('2026-03-31');
    const paise = (key: 'debit' | 'credit') => lines.reduce((sum, l) => sum + BigInt(l[key].replace('.', '')), 0n);
    expect(paise('debit')).toBe(paise('credit'));
    expect(paise('debit')).toBe(BigInt((overview.result?.netProfit ?? '').replace(/[-.]/g, '')));
  });

  it('cannot be closed twice', async () => {
    expect(reason(await call('post', `${year()}/close`).send(closeBody(overview)))).toBe('YEAR_END_ALREADY_CLOSED');
  });

  it('protects the closing journal from being voided on its own', async () => {
    const id = closed.closing?.transferVoucherId;
    if (!id) return;
    const res = await call('post', `/accounting/vouchers/${id}/void`).send({ reason: 'Trying to void the closing journal' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await readOverview()).status).toBe('closed');
  });

  it('opens the next year with the same balances', async () => {
    const res = await call('get', `${year()}/carry-forward`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ matches: true, differences: [] });
  });

  it('hides the profit and the carry-forward figures from a role without them', async () => {
    const operator = await loginAs(app, 'data-entry-operator');
    const seen = await call('get', `${year()}/year-end`, operator);
    expect(seen.status).toBe(200);
    expect(yearEndOverview.parse(seen.body)).toMatchObject({ result: null, closing: { netProfit: null, closingStock: null } });
    const proof = await call('get', `${year()}/carry-forward`, operator);
    expect(proof.status).toBe(403);
    expect(reason(proof)).toBe('RBAC_PERMISSION_MISSING');
  });

  it('exports a final workbook only after confirmation, and records it', async () => {
    const refused = await call('post', '/reports/itr-pack/export').send({ financialYearId: fyId });
    expect(refused.status).toBe(400);
    const res = await call('post', '/reports/itr-pack/export').send({ financialYearId: fyId, confirmed: true }).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on('data', (c: Buffer) => parts.push(c));
      r.on('end', () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    // An .xlsx file is a zip archive.
    expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect(res.headers['content-disposition']).not.toContain('PROVISIONAL');
    const info = itrPackInfo.parse((await call('get', `/reports/itr-pack?financialYearId=${fyId}`)).body);
    expect(info.exports[0]).toMatchObject({ provisional: false, bytes: (res.body as Buffer).length });
  });

  it('shows on the firm board as closed with final papers, for the firm only', async () => {
    const scopes = await request(app.server).get('/api/v1/me/scopes').set('Authorization', `Bearer ${manager}`);
    const list = (Array.isArray(scopes.body) ? scopes.body : (scopes.body as { data: unknown[] }).data) as { scopeType: string; scopeId: string }[];
    const firm = list.find((s) => s.scopeType === 'ca_firm');
    const board = await request(app.server)
      .get('/api/v1/practice/year-end/status?fy=2025&status=closed')
      .set('Authorization', `Bearer ${manager}`)
      .set('X-Scope', `ca_firm:${firm?.scopeId ?? ''}`);
    expect(board.status).toBe(200);
    const row = practiceYearEndResponse.parse(board.body).data.find((r) => r.company.id === demo.companyAId);
    expect(row).toMatchObject({ status: 'closed', lastPack: { provisional: false } });
    // Status only: no money crosses from a client to the firm view.
    expect(JSON.stringify(board.body)).not.toMatch(/netProfit|closingStock/);

    const fromCompany = await call('get', '/practice/year-end/status?fy=2025');
    expect(fromCompany.status).toBe(403);
  });
});

describe('reopening', () => {
  it('needs a real reason', async () => {
    const res = await call('post', `${year()}/reopen`).send({ reason: 'short' });
    expect(res.status).toBe(422);
    expect(reason(res)).toBe('YEAR_END_REASON_REQUIRED');
  });

  it('cancels the journal, restores the lock and keeps the history', async () => {
    const res = await call('post', `${year()}/reopen`).send({ reason: REASON });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const reopened = yearEndOverview.parse(res.body);
    expect(reopened.status).toBe('open');
    expect(reopened.closing).toBeNull();
    expect(reopened.lock.current).toBe(overview.lock.current);
    expect(reopened.result?.netProfit).toBe(overview.result?.netProfit);
    expect(reopened.history[0]).toMatchObject({ status: 'reopened', reopenReason: REASON, note: MARKER });
    const id = reopened.history[0]?.transferVoucherId;
    if (id) expect((await call('get', `/accounting/vouchers/${id}`)).body).toMatchObject({ status: 'voided' });
  });
});
