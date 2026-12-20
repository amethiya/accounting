import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as expenses from '../../modules/expenses/expenses.documents.service.js';
import '../../modules/expenses/expenses.review-adapter.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as review from '../../modules/review/review.service.js';

/**
 * T-1504 D9: demo expenses and their review items, written ENTIRELY through service functions (masters, the
 * expenses core, the review engine) in a widened (platform) session on the owner connection, like
 * `seed-purchase.ts`.
 *
 *   Company A (practice, Demo CA Firm): bank account "HDFC Current A/c" if none, suppliers "Apex Legal
 *     Associates" (27, GSTIN, 15 credit days) and "Sharma Stationers" (27, GSTIN). Entered by
 *     demo-data-entry-operator: one POSTED paid-from-Cash stationery expense with ITC, one POSTED payable
 *     legal-fees expense with an RCM line (both approved by demo-ca-manager through the firm), two
 *     SUBMITTED (fuel with a typed vendor, no GSTIN and no tax rate; staff welfare marked eligible, to be
 *     corrected), one RETURNED by demo-ca-manager, one draft whose vendor bill number duplicates the posted
 *     stationery expense.
 *   Company D (internal): one expense submitted by demo-d-accountant awaiting demo-d-owner.
 *
 * Idempotent: every expense is created under a fixed idempotency key (`seed-expenses:<key>`), so a second run
 * replays the earlier document and does nothing further. Receipts are not seeded (files).
 */

const KEY = 'seed-expenses';
const NOTE_RETURN = 'Staff welfare GST is blocked - mark line 1 ineligible.';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedExpensesDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed expenses: "${name}" was not found; run the demo, review and purchase seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const companyD = await idOf('Demo Company D', 'companies');

  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const operatorA = await actor('data-entry-operator', 'data-entry-operator', { scopeType: 'company', scopeId: companyA });
  const ownerA = await actor('business-owner', 'business-owner', { scopeType: 'company', scopeId: companyA });
  const managerA = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });
  const accountantD = await actor('d-accountant', 'accountant-manager', { scopeType: 'company', scopeId: companyD });
  const ownerD = await actor('d-owner', 'business-owner', { scopeType: 'company', scopeId: companyD });

  let documents = 0;
  documents += await inTransaction(pool, (client) => seedCompanyA(client, companyA, operatorA, ownerA, managerA));
  documents += await inTransaction(pool, (client) => seedCompanyD(client, companyD, ownerD, accountantD));
  return { documents };
}

async function inTransaction(pool: Pool, work: (client: PoolClient) => Promise<number>): Promise<number> {
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      count = await work(client);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      takeAfterCommit(client);
      throw err;
    }
    for (const action of takeAfterCommit(client)) await action();
  } finally {
    client.release();
  }
  return count;
}

function ctxOf(client: PoolClient, companyId: string, actor: Actor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ today: string }>("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS today");
  return rows[0]!.today;
}

async function taxRateId(client: PoolClient, companyId: string, rate: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM tax_rates WHERE company_id = $1 AND rate = $2::numeric AND status = $3 ORDER BY created_at LIMIT 1', [companyId, rate, 'active']);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed expenses: no active ${rate}% tax rate for company ${companyId}.`);
  return id;
}

async function categoryId(client: PoolClient, companyId: string, name: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM expense_categories WHERE company_id = $1 AND name = $2', [companyId, name]);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed expenses: no expense category "${name}" for company ${companyId}.`);
  return id;
}

async function ensureParty(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createParty>[2]): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await masters.createParty(client, companyId, body, { userId: actor.userId })).id;
}

type Line = { categoryId: string; description?: string; amount: string; taxRateId?: string; reverseCharge?: boolean; itcEligibility?: 'eligible' | 'ineligible' | 'reversal' };

interface ExpenseSpec {
  key: string;
  paymentMode: 'paid' | 'payable';
  partyId?: string;
  vendorName?: string;
  vendorStateCode?: string;
  vendorBillNumber?: string;
  notes: string;
  lines: Line[];
  flow: 'draft' | 'submitted' | 'returned' | 'posted';
}

/** Creates (or replays) one expense and drives it through its flow. Returns 1 when it was new. */
async function run(client: PoolClient, companyId: string, date: string, maker: Actor, reviewer: Actor | null, spec: ExpenseSpec): Promise<number> {
  const makerCtx = ctxOf(client, companyId, maker);
  const created = await expenses.createDraft(
    makerCtx,
    {
      date,
      paymentMode: spec.paymentMode,
      ...(spec.partyId ? { partyId: spec.partyId } : {}),
      ...(spec.vendorName ? { vendorName: spec.vendorName, vendorStateCode: spec.vendorStateCode ?? '27' } : {}),
      ...(spec.vendorBillNumber ? { vendorBillNumber: spec.vendorBillNumber, vendorBillDate: date } : {}),
      notes: spec.notes,
      lines: spec.lines,
    },
    { idempotency: { key: `${KEY}:${spec.key}`, hash: createHash('sha256').update(`${KEY}:${spec.key}`).digest('hex') } },
  );
  if (created.replayed) return 0;
  if (spec.flow === 'draft') return 1;

  const detail = await expenses.getDetail(makerCtx, created.id);
  const submitted = await review.submit(makerCtx, { documentType: 'expense', documentId: created.id, documentVersion: detail.version });
  if (spec.flow === 'submitted' || !reviewer) return 1;

  const reviewerCtx = ctxOf(client, companyId, reviewer);
  await review.open(reviewerCtx, submitted.item.id);
  if (spec.flow === 'returned') {
    await review.reject(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, comment: NOTE_RETURN });
  } else {
    await review.approve(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
  }
  return 1;
}

async function seedCompanyA(client: PoolClient, companyId: string, operator: Actor, owner: Actor, manager: Actor): Promise<number> {
  const date = await today(client);
  const r18 = await taxRateId(client, companyId, '18');

  if (!(await masters.findLedgerByName(client, companyId, 'HDFC Current A/c'))) {
    await masters.createBankAccount(client, companyId, { name: 'HDFC Current A/c', bankName: 'HDFC Bank', accountNumber: '50200012345678', ifsc: 'HDFC0000123' }, { userId: owner.userId });
  }
  const apex = await ensureParty(client, companyId, owner, { name: 'Apex Legal Associates', partyType: 'supplier', stateCode: '27', gstin: '27AABCA1234F1Z5', creditDays: 15 });
  const sharma = await ensureParty(client, companyId, owner, { name: 'Sharma Stationers', partyType: 'supplier', stateCode: '27', gstin: '27AABCS1234G1Z2' });

  const stationery = await categoryId(client, companyId, 'Printing & Stationery');
  const legal = await categoryId(client, companyId, 'Professional & Legal Fees');
  const fuel = await categoryId(client, companyId, 'Vehicle Running & Fuel');
  const welfare = await categoryId(client, companyId, 'Staff Welfare & Employee Benefits');

  const specs: ExpenseSpec[] = [
    { key: 'A1', flow: 'posted', paymentMode: 'paid', partyId: sharma, vendorBillNumber: 'SS/2026/55', notes: 'Office stationery',
      lines: [{ categoryId: stationery, description: 'Paper, files and pens', amount: '2360.00', taxRateId: r18 }] },
    { key: 'A2', flow: 'posted', paymentMode: 'payable', partyId: apex, vendorBillNumber: 'AL/221', notes: 'Legal fees, reverse charge',
      lines: [{ categoryId: legal, description: 'Agreement drafting', amount: '10000.00', taxRateId: r18, reverseCharge: true }] },
    { key: 'A3', flow: 'submitted', paymentMode: 'paid', vendorName: 'Highway Fuel Point', vendorBillNumber: 'HFP-8841', notes: 'Fuel for delivery van',
      lines: [{ categoryId: fuel, description: 'Diesel', amount: '3200.00' }] },
    { key: 'A4', flow: 'submitted', paymentMode: 'paid', partyId: sharma, vendorBillNumber: 'SS/2026/61', notes: 'Staff welfare marked eligible (to be corrected)',
      lines: [{ categoryId: welfare, description: 'Diwali gifts for staff', amount: '5900.00', taxRateId: r18, itcEligibility: 'eligible' }] },
    { key: 'A5', flow: 'returned', paymentMode: 'paid', partyId: sharma, vendorBillNumber: 'SS/2026/64', notes: 'Staff welfare snacks',
      lines: [{ categoryId: welfare, description: 'Tea and snacks', amount: '1180.00', taxRateId: r18, itcEligibility: 'eligible' }] },
    { key: 'A6', flow: 'draft', paymentMode: 'paid', partyId: sharma, vendorBillNumber: 'SS/2026/55', notes: 'Same vendor bill number as a posted expense (shows the warning)',
      lines: [{ categoryId: stationery, description: 'Duplicate bill', amount: '590.00', taxRateId: r18 }] },
  ];
  let created = 0;
  for (const spec of specs) created += await run(client, companyId, date, operator, manager, spec);
  return created;
}

async function seedCompanyD(client: PoolClient, companyId: string, _owner: Actor, accountant: Actor): Promise<number> {
  const date = await today(client);
  const stationery = await categoryId(client, companyId, 'Printing & Stationery');
  return run(client, companyId, date, accountant, null, {
    key: 'D1', flow: 'submitted', paymentMode: 'paid', vendorName: 'Pune Print Shop', notes: 'Showroom printing awaiting the owner',
    lines: [{ categoryId: stationery, description: 'Brochures', amount: '1500.00' }],
  });
}
