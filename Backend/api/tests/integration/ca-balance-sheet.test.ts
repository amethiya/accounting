import { balanceSheetResponse, caBalanceSheetResponse, type CaBalanceSheetResponse, type CaFormatHead } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
// See helpers/live-env.ts's doc comment.
import './helpers/live-env.js';

/**
 * T-5801 against the seeded database: the CA format ties to the ordinary balance sheet, last year stands beside it, a ledger
 * can be moved, notes are kept per year, and nobody without the right sees or changes any of it. Leaves its choices removed.
 */
const PATH = '/reports/balance-sheet-ca';
let app: FastifyInstance;
let demo: DemoIds;
let manager: string;
let admin: Client;

const call = (method: 'get' | 'put' | 'post', path: string, token = manager, companyId = demo.companyAId) =>
  request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);
const reason = (res: { body: unknown }): string | undefined => (res.body as { error?: { reason?: string } }).error?.reason;
async function statement(asOf: string, token = manager, companyId = demo.companyAId): Promise<CaBalanceSheetResponse> {
  const res = await call('get', `${PATH}?asOf=${asOf}`, token, companyId);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return caBalanceSheetResponse.parse(res.body);
}
const line = (s: CaBalanceSheetResponse, head: CaFormatHead): string[] | undefined => s.lines.find((l) => l.head === head)?.amounts;

const clean = async (): Promise<void> => {
  await admin.query('DELETE FROM ca_format_heads WHERE company_id = $1', [demo.companyAId]);
  await admin.query('DELETE FROM ca_format_notes WHERE company_id = $1', [demo.companyAId]);
};

beforeAll(async () => {
  const pg = await import('pg');
  admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  await admin.query("SELECT set_config('app.is_platform_scope', 'true', false)");
  demo = await loadDemoIds(admin);
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  manager = await loginAs(app, 'ca-manager');
  await clean();
}, 60_000);

afterAll(async () => {
  await clean();
  await admin.end();
  await app.close();
});

describe('figures', () => {
  it('ties, and carries the same owners, stock and profit as the ordinary balance sheet', async () => {
    const s = await statement('2026-12-20');
    expect(s.balanced).toBe(true);
    expect(s.totals.assets).toEqual(s.totals.liabilities);
    expect(s.columns.map((c) => [c.asOf, c.basis])).toEqual([['2026-12-20', 'books'], ['2026-03-31', 'books']]);

    const plain = balanceSheetResponse.parse((await call('get', '/reports/balance-sheet?asOf=2026-12-20&compareAsOf=2026-03-31')).body);
    if (plain.stock.closing.some((v) => v !== '0.00')) expect(line(s, 'inventories')).toEqual(plain.stock.closing);
    // Showing advances where they belong lifts both totals by the same amount, never lowers them.
    s.totals.assets.forEach((v, i) => expect(new Decimal(v).gte(plain.totals.assets[i]!)).toBe(true));
    // Ledger by ledger nothing is lost: assets less liabilities of the listed ledgers equals the ordinary sheet's.
    const net = (rows: { kind: string; amounts: string[] }[]) => rows.filter((r) => r.kind === 'ledger').reduce((t, r) => t.plus(r.amounts[0]!), new Decimal(0));
    const assetHeads = new Set(['property_plant_equipment', 'non_current_investments', 'other_non_current_assets', 'inventories', 'trade_receivables', 'cash_bank', 'short_term_loans_advances', 'other_current_assets']);
    const own = s.ledgers.reduce((t, l) => (assetHeads.has(l.head) ? t.plus(l.amounts[0]!) : t.minus(l.amounts[0]!)), new Decimal(0));
    expect(own.toFixed(2)).toBe(net(plain.assets).minus(net(plain.liabilities)).toFixed(2));
  });

  it('takes last year from the opening balances in the first year of the books', async () => {
    const s = await statement('2026-03-31');
    expect(s.columns[1]).toEqual({ key: 'previous', asOf: '2025-03-31', basis: 'opening' });
    expect(s.balanced).toBe(true);
    expect(s.checks.map((c) => c.code)).toContain('previous_from_openings');
  });

  it('shows one column when the books start in the middle of the year', async () => {
    // Company B has no entries, so its start date may still change.
    const set = (date: string) => admin.query('UPDATE accounting_settings SET books_start_date = $2 WHERE company_id = $1', [demo.companyBId, date]);
    const { rows } = await admin.query<{ books_start_date: string }>('SELECT books_start_date::text FROM accounting_settings WHERE company_id = $1', [demo.companyBId]);
    const firmOwner = await loginAs(app, 'ca-owner');
    await set('2026-06-01');
    try {
      expect((await statement('2026-12-20', firmOwner, demo.companyBId)).columns).toHaveLength(1);
    } finally {
      await set(rows[0]!.books_start_date);
    }
  });

  it('gives each owner and each asset a note that ends on its line', async () => {
    const s = await statement('2026-12-20');
    for (const l of s.lines) expect(s.notes[l.noteNo - 1]!.rows.at(-1)!.amounts).toEqual(l.amounts);
    // opening + the year's movements = closing, for every ledger that shows its movements.
    for (const head of ['owners_capital', 'property_plant_equipment'] as const) {
      const rows = s.notes.find((n) => n.head === head)?.rows ?? [];
      let running = new Decimal(0);
      for (const r of rows) {
        if (r.kind === 'heading') running = new Decimal(0);
        else if (r.labelKey === 'closing') expect(running.toFixed(2)).toBe(r.amounts[0]);
        else if (r.kind === 'row') running = running.plus(r.amounts[0] ?? '0');
      }
    }
  });
});

describe('moving a ledger', () => {
  it('moves it, keeps the total, and puts it back', async () => {
    const before = await statement('2026-12-20');
    const ledger = before.ledgers.find((l) => l.head === 'other_current_liabilities')!;
    expect((await call('put', `${PATH}/heads`).send({ ledgerId: ledger.ledgerId, head: 'long_term_provisions' })).status).toBe(204);
    const moved = await statement('2026-12-20');
    expect(moved.ledgers.find((l) => l.ledgerId === ledger.ledgerId)).toMatchObject({ head: 'long_term_provisions', chosen: true });
    expect(moved.balanced).toBe(true);
    expect((await call('put', `${PATH}/heads`).send({ ledgerId: ledger.ledgerId, head: null })).status).toBe(204);
    expect((await statement('2026-12-20')).lines).toEqual(before.lines);
  });

  it('refuses an income ledger, an unknown line and another company', async () => {
    const { rows } = await admin.query<{ id: string }>("SELECT l.id FROM ledgers l JOIN ledger_groups g ON g.id = l.group_id WHERE l.company_id = $1 AND g.nature = 'income' LIMIT 1", [demo.companyAId]);
    const res = await call('put', `${PATH}/heads`).send({ ledgerId: rows[0]!.id, head: 'cash_bank' });
    expect(res.status).toBe(422);
    expect(reason(res)).toBe('CA_FORMAT_LEDGER_INVALID');
    expect((await call('put', `${PATH}/heads`).send({ ledgerId: rows[0]!.id, head: 'nonsense' })).status).toBe(400);
    const { rows: other } = await admin.query<{ id: string }>("SELECT l.id FROM ledgers l JOIN ledger_groups g ON g.id = l.group_id WHERE l.company_id = $1 AND g.nature = 'asset' LIMIT 1", [demo.companyBId]);
    expect(reason(await call('put', `${PATH}/heads`).send({ ledgerId: other[0]!.id, head: 'cash_bank' }))).toBe('CA_FORMAT_LEDGER_INVALID');
  });
});

describe('written notes', () => {
  const save = (body: object) => call('put', `${PATH}/notes`).send(body);
  const text = async (asOf: string) => (await statement(asOf)).texts.find((t) => t.key === 'policies');

  it('keeps one text a year, carries the last one forward, and refuses a stale save', async () => {
    expect((await save({ asOf: '2026-03-31', key: 'policies', text: 'Accounts are kept on accrual basis.', expectedVersion: null })).status).toBe(204);
    expect(await text('2026-03-31')).toEqual({ key: 'policies', text: 'Accounts are kept on accrual basis.', version: 1, carriedFrom: null });
    expect(await text('2026-12-20')).toEqual({ key: 'policies', text: 'Accounts are kept on accrual basis.', version: null, carriedFrom: '2025-26' });
    expect(reason(await save({ asOf: '2026-03-31', key: 'policies', text: 'Late', expectedVersion: null }))).toBe('CA_FORMAT_NOTE_CONFLICT');
    expect((await save({ asOf: '2026-12-20', key: 'policies', text: '', expectedVersion: null })).status).toBe(204);
    expect(await text('2026-12-20')).toEqual({ key: 'policies', text: '', version: 1, carriedFrom: null });
    expect((await statement('2026-03-31')).notes[0]).toMatchObject({ no: 1, textKey: 'policies' });
  });

  it('writes the change to the log without the text', async () => {
    const { rows } = await admin.query<{ summary: Record<string, unknown> }>("SELECT summary FROM audit_log WHERE company_id = $1 AND action = 'ca_format.note_saved' ORDER BY occurred_at DESC LIMIT 1", [demo.companyAId]);
    expect(rows[0]!.summary).toEqual({ note: 'policies', financialYear: '2026-27', version: 1, empty: true });
  });
});

describe('who may', () => {
  it('shows it to nobody without profit figures, and lets only accounting editors change it', async () => {
    const operator = await loginAs(app, 'data-entry-operator');
    expect((await call('get', `${PATH}?asOf=2026-12-20`, operator)).status).toBe(403);
    expect((await call('put', `${PATH}/notes`, operator).send({ asOf: '2026-12-20', key: 'other', text: 'x', expectedVersion: null })).status).toBe(403);
    const auditor = await loginAs(app, 'auditor');
    expect((await call('get', `${PATH}?asOf=2026-12-20`, auditor)).status).toBe(200);
    expect((await call('put', `${PATH}/notes`, auditor).send({ asOf: '2026-12-20', key: 'other', text: 'x', expectedVersion: null })).status).toBe(403);
  });
});

describe('export', () => {
  // The PDF is the same table through the shared renderer, which has its own tests.
  it('gives the statement and its notes as one file', async () => {
    const res = await call('post', '/reports/balance_sheet_ca/export').send({ format: 'xlsx', params: { asOf: '2026-12-20' }, confirmed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }, 60_000);
});
