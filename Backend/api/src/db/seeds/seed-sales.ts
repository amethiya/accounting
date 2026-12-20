import { and, eq, isNull } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as review from '../../modules/review/review.service.js';
import * as core from '../../modules/sales/sales.documents.service.js';
import { INVOICE_SPEC } from '../../modules/sales/sales.invoices.service.js';
import '../../modules/sales/sales.review-adapter.js';
import { companies } from '../schema/index.js';

/**
 * T-1303 D9 — demo sales invoices and their review items, written ENTIRELY through service functions
 * (masters, the sales core, the review engine) in a widened (platform) session on the owner
 * connection, like `seed-inventory.ts`.
 *
 *   Company A (practice, Demo CA Firm): customers "Sharma Traders" (27, GSTIN), "Bengaluru Retail Pvt
 *     Ltd" (29, GSTIN, credit limit 10000.00) and "Walk-in Customer" (27, no GSTIN); the T-1205 goods
 *     items at 18 % / 12 % and a service item "Annual Maintenance" (SAC 998719 on the line, 18 %). Invoices raised
 *     by demo-sales-user: one POSTED intra-state and one POSTED inter-state (approved by
 *     demo-ca-manager through the firm), two SUBMITTED (the Bengaluru one exceeds the credit limit),
 *     one RETURNED by demo-ca-manager, one plain draft.
 *   Company D (internal): one invoice submitted by demo-d-accountant, awaiting demo-d-owner.
 *
 * Idempotent: every invoice is created under a fixed idempotency key (`seed-sales:<key>`), so a
 * second run replays the earlier document and does nothing further; customers, items and the
 * company GSTIN are created only when missing. Needs `seed-inventory.ts` to have run first.
 */

const KEY = 'seed-sales';
const NOTE_RETURN = 'Wrong place of supply - goods delivered in Karnataka.';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedSalesDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed sales: "${name}" was not found; run the demo, review and inventory seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const companyD = await idOf('Demo Company D', 'companies');

  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const salesA = await actor('sales-user', 'sales-user', { scopeType: 'company', scopeId: companyA });
  const ownerA = await actor('business-owner', 'business-owner', { scopeType: 'company', scopeId: companyA });
  const managerA = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });
  const accountantD = await actor('d-accountant', 'accountant-manager', { scopeType: 'company', scopeId: companyD });
  const ownerD = await actor('d-owner', 'business-owner', { scopeType: 'company', scopeId: companyD });

  // A GST invoice needs the company's GSTIN and state (Q-SAL-01 A). Company A has them from the demo seed; D is filled here.
  const [profileD] = await db.select({ gstin: companies.gstin }).from(companies).where(eq(companies.id, companyD)).limit(1);
  if (profileD && profileD.gstin === null) {
    await db.update(companies).set({ gstin: '27AAACD1234E1Z8', stateCode: '27' }).where(and(eq(companies.id, companyD), isNull(companies.gstin)));
  }

  let documents = 0;
  documents += await inTransaction(pool, (client) => seedCompanyA(client, companyA, salesA, ownerA, managerA));
  documents += await inTransaction(pool, (client) => seedCompanyD(client, companyD, ownerD, accountantD));
  return { documents };
}

async function inTransaction(pool: Pool, work: (client: PoolClient) => Promise<number>): Promise<number> {
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit, review and sales tables are row-level secured).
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
  if (!id) throw new Error(`Seed sales: no active ${rate}% tax rate for company ${companyId}.`);
  return id;
}

async function ensureCustomer(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createParty>[2]): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await masters.createParty(client, companyId, body, { userId: actor.userId })).id;
}

async function ensureItem(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createItem>[2]): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM items WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await masters.createItem(client, companyId, body, { userId: actor.userId })).id;
}

type Line = { itemId: string; hsnCode?: string; quantity: string; rate: string; taxRateId: string; discount?: { kind: 'percent' | 'amount'; value: string } };

interface InvoiceSpec {
  key: string;
  customerId: string;
  notes: string;
  lines: Line[];
  placeOfSupply?: string;
  flow: 'draft' | 'submitted' | 'returned' | 'posted';
}

/** Creates (or replays) one invoice and drives it through its flow. Returns 1 when it was new. */
async function run(client: PoolClient, companyId: string, date: string, maker: Actor, reviewer: Actor | null, spec: InvoiceSpec): Promise<number> {
  const makerCtx = ctxOf(client, companyId, maker);
  const created = await core.createDraft(
    makerCtx,
    INVOICE_SPEC,
    {
      date,
      customerId: spec.customerId,
      ...(spec.placeOfSupply ? { placeOfSupply: spec.placeOfSupply } : {}),
      notes: spec.notes,
      lines: spec.lines.map((l) => ({ ...l, discount: l.discount ?? null })),
    },
    { idempotency: { key: `${KEY}:${spec.key}`, hash: createHash('sha256').update(`${KEY}:${spec.key}`).digest('hex') } },
  );
  if (created.replayed) return 0;
  if (spec.flow === 'draft') return 1;

  const header = (await core.getDetail(makerCtx, INVOICE_SPEC, created.id));
  const submitted = await review.submit(makerCtx, { documentType: 'sales_invoice', documentId: created.id, documentVersion: header.version });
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

async function seedCompanyA(client: PoolClient, companyId: string, sales: Actor, owner: Actor, manager: Actor): Promise<number> {
  const date = await today(client);
  const r18 = await taxRateId(client, companyId, '18');
  const r12 = await taxRateId(client, companyId, '12');

  const sharma = await ensureCustomer(client, companyId, owner, {
    name: 'Sharma Traders', partyType: 'customer', stateCode: '27', gstin: '27AABCS1429B1Z1', creditDays: 30,
  });
  const bengaluru = await ensureCustomer(client, companyId, owner, {
    name: 'Bengaluru Retail Pvt Ltd', partyType: 'customer', stateCode: '29', gstin: '29AABCB5055K1Z6', creditDays: 15, creditLimit: '10000.00',
  });
  const walkIn = await ensureCustomer(client, companyId, owner, { name: 'Walk-in Customer', partyType: 'customer', stateCode: '27' });

  // The T-1205 goods items (opening stock), with their HSN; created here only if that seed did not run.
  const widget = await ensureItem(client, companyId, owner, { name: 'Demo Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '100', openingStockRate: '50' });
  const gadget = await ensureItem(client, companyId, owner, { name: 'Demo Gadget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '60', openingStockRate: '120' });
  const maintenance = await ensureItem(client, companyId, owner, { name: 'Annual Maintenance', itemType: 'service', unit: 'NOS', taxRateId: r18 });

  // The practice firm reviews invoices: Company A is `auto` with an engaged firm (Q-REV-01 A), no override needed.
  const specs: InvoiceSpec[] = [
    { key: 'A1', flow: 'posted', customerId: sharma, notes: 'Widgets for the Pune branch',
      lines: [{ itemId: widget, quantity: '10', rate: '150.00', taxRateId: r18 }, { itemId: maintenance, hsnCode: '998719', quantity: '1', rate: '2500.00', taxRateId: r18 }] },
    { key: 'A2', flow: 'posted', customerId: bengaluru, notes: 'Gadgets, delivered to Bengaluru',
      lines: [{ itemId: gadget, quantity: '5', rate: '300.00', taxRateId: r12 }] },
    { key: 'A3', flow: 'submitted', customerId: sharma, notes: 'Monthly supply',
      lines: [{ itemId: widget, quantity: '4', rate: '150.00', taxRateId: r18, discount: { kind: 'percent', value: '10' } }] },
    { key: 'A4', flow: 'submitted', customerId: bengaluru, notes: 'Bulk order above the credit limit',
      lines: [{ itemId: gadget, quantity: '40', rate: '300.00', taxRateId: r12 }] },
    { key: 'A5', flow: 'returned', customerId: walkIn, notes: 'Counter sale',
      lines: [{ itemId: widget, quantity: '2', rate: '150.00', taxRateId: r18 }] },
    { key: 'A6', flow: 'draft', customerId: sharma, notes: 'Quote follow-up, not yet submitted',
      lines: [{ itemId: widget, quantity: '1', rate: '150.00', taxRateId: r18 }] },
  ];
  let created = 0;
  for (const spec of specs) created += await run(client, companyId, date, sales, manager, spec);
  return created;
}

async function seedCompanyD(client: PoolClient, companyId: string, owner: Actor, accountant: Actor): Promise<number> {
  const date = await today(client);
  const r18 = await taxRateId(client, companyId, '18');
  const customer = await ensureCustomer(client, companyId, owner, { name: 'Showroom Walk-in', partyType: 'customer', stateCode: '27' });
  const item = await ensureItem(client, companyId, owner, { name: 'Demo Showroom Item', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '25', openingStockRate: '200' });
  return run(client, companyId, date, accountant, null, {
    key: 'D1', flow: 'submitted', customerId: customer, notes: 'Showroom sale awaiting the owner',
    lines: [{ itemId: item, quantity: '3', rate: '350.00', taxRateId: r18 }],
  });
}
