import { and, eq, isNull } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as masters from '../../modules/masters/masters.service.js';
import { BILL_SPEC } from '../../modules/purchase/purchase.bills.service.js';
import * as core from '../../modules/purchase/purchase.documents.service.js';
import '../../modules/purchase/purchase.review-adapter.js';
import * as review from '../../modules/review/review.service.js';
import { companies } from '../schema/index.js';

/**
 * T-1403 D9: demo purchase bills and their review items, written ENTIRELY through service functions
 * (masters, the purchase core, the review engine) in a widened (platform) session on the owner
 * connection, like `seed-sales.ts`.
 *
 *   Company A (practice, Demo CA Firm): suppliers "Mehta Steel Suppliers" (27, GSTIN, 30 credit days),
 *     "Karnataka Components Pvt Ltd" (29, GSTIN), "Ramesh Transport" (27, no GSTIN) and "CloudSoft Inc"
 *     (96, no GSTIN); service items "Goods Transport Charges" (SAC 996511, 5 %) and "Software
 *     Subscription" (SAC 997331, 18 %), and the T-1205 goods items. Bills entered by
 *     demo-data-entry-operator: one POSTED intra-state and one POSTED inter-state (approved by
 *     demo-ca-manager through the firm), two SUBMITTED (one with an RCM transport line, one with an
 *     ineligible line and a supplier bill total Rs 1.00 above the computed total), one RETURNED by
 *     demo-ca-manager, one draft whose supplier bill number duplicates a posted bill.
 *   Company D (internal): one bill submitted by demo-d-accountant, awaiting demo-d-owner.
 *
 * Idempotent: every bill is created under a fixed idempotency key (`seed-purchase:<key>`), so a second
 * run replays the earlier document and does nothing further; suppliers and items are created only when
 * missing. Runs after the last sales seed (needs the inventory seed's goods items and the demo users).
 */

const KEY = 'seed-purchase';
const NOTE_RETURN = 'ITC on staff welfare items is blocked - mark line 2 ineligible.';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedPurchaseDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed purchase: "${name}" was not found; run the demo, review, inventory and sales seeds first.`);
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

  // Reverse charge and GST bills need the company's GSTIN and state; Company D is filled here if the sales seed did not.
  const [profileD] = await db.select({ gstin: companies.gstin }).from(companies).where(eq(companies.id, companyD)).limit(1);
  if (profileD && profileD.gstin === null) {
    await db.update(companies).set({ gstin: '27AAACD1234E1Z8', stateCode: '27' }).where(and(eq(companies.id, companyD), isNull(companies.gstin)));
  }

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
  if (!id) throw new Error(`Seed purchase: no active ${rate}% tax rate for company ${companyId}.`);
  return id;
}

async function ensureParty(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createParty>[2]): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await masters.createParty(client, companyId, body, { userId: actor.userId })).id;
}

async function ensureItem(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createItem>[2]): Promise<string> {
  const found = await client.query<{ id: string }>('SELECT id FROM items WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  if (found.rows[0]) return found.rows[0].id;
  return (await masters.createItem(client, companyId, body, { userId: actor.userId })).id;
}

type Line = { itemId: string; hsnCode?: string; quantity: string; rate: string; taxRateId: string; reverseCharge?: boolean; itcEligibility?: 'eligible' | 'ineligible' | 'reversal' };

interface BillSpec {
  key: string;
  supplierId: string;
  supplierBillNumber: string;
  supplierBillTotal?: string;
  notes: string;
  lines: Line[];
  flow: 'draft' | 'submitted' | 'returned' | 'posted';
}

/** Creates (or replays) one bill and drives it through its flow. Returns 1 when it was new. */
async function run(client: PoolClient, companyId: string, date: string, maker: Actor, reviewer: Actor | null, spec: BillSpec): Promise<number> {
  const makerCtx = ctxOf(client, companyId, maker);
  const created = await core.createDraft(
    makerCtx,
    BILL_SPEC,
    {
      date,
      supplierId: spec.supplierId,
      supplierBillNumber: spec.supplierBillNumber,
      supplierBillDate: date,
      ...(spec.supplierBillTotal ? { supplierBillTotal: spec.supplierBillTotal } : {}),
      notes: spec.notes,
      lines: spec.lines.map((l) => ({ ...l, discount: null })),
    },
    { idempotency: { key: `${KEY}:${spec.key}`, hash: createHash('sha256').update(`${KEY}:${spec.key}`).digest('hex') } },
  );
  if (created.replayed) return 0;
  if (spec.flow === 'draft') return 1;

  const header = await core.getDetail(makerCtx, BILL_SPEC, created.id);
  const submitted = await review.submit(makerCtx, { documentType: 'purchase_bill', documentId: created.id, documentVersion: header.version });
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
  const r12 = await taxRateId(client, companyId, '12');
  const r5 = await taxRateId(client, companyId, '5');

  const mehta = await ensureParty(client, companyId, owner, { name: 'Mehta Steel Suppliers', partyType: 'supplier', stateCode: '27', gstin: '27AABCM1234N1Z3', creditDays: 30 });
  const karnataka = await ensureParty(client, companyId, owner, { name: 'Karnataka Components Pvt Ltd', partyType: 'supplier', stateCode: '29', gstin: '29AABCK1234L1Z5' });
  const ramesh = await ensureParty(client, companyId, owner, { name: 'Ramesh Transport', partyType: 'supplier', stateCode: '27' });
  await ensureParty(client, companyId, owner, { name: 'CloudSoft Inc', partyType: 'supplier', stateCode: '96' });

  const widget = await ensureItem(client, companyId, owner, { name: 'Demo Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '100', openingStockRate: '50' });
  const gadget = await ensureItem(client, companyId, owner, { name: 'Demo Gadget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '60', openingStockRate: '120' });
  const transport = await ensureItem(client, companyId, owner, { name: 'Goods Transport Charges', itemType: 'service', unit: 'NOS', taxRateId: r5 });
  const software = await ensureItem(client, companyId, owner, { name: 'Software Subscription', itemType: 'service', unit: 'NOS', taxRateId: r18 });

  const specs: BillSpec[] = [
    { key: 'A1', flow: 'posted', supplierId: mehta, supplierBillNumber: 'MS/2026/101', notes: 'Widgets restock',
      lines: [{ itemId: widget, quantity: '10', rate: '100.00', taxRateId: r18 }] },
    { key: 'A2', flow: 'posted', supplierId: karnataka, supplierBillNumber: 'KC-7781', notes: 'Gadgets from Bengaluru',
      lines: [{ itemId: gadget, quantity: '5', rate: '200.00', taxRateId: r12 }] },
    { key: 'A3', flow: 'submitted', supplierId: ramesh, supplierBillNumber: 'RT-0042', notes: 'Freight inward, reverse charge',
      lines: [{ itemId: transport, hsnCode: '996511', quantity: '1', rate: '4000.00', taxRateId: r5, reverseCharge: true }] },
    { key: 'A4', flow: 'submitted', supplierId: mehta, supplierBillNumber: 'MS/2026/102', supplierBillTotal: '1771.00', notes: 'Widgets and a subscription (total on bill is Rs 1.00 off)',
      lines: [{ itemId: widget, quantity: '10', rate: '100.00', taxRateId: r18 }, { itemId: software, hsnCode: '997331', quantity: '1', rate: '500.00', taxRateId: r18, itcEligibility: 'ineligible' }] },
    { key: 'A5', flow: 'returned', supplierId: karnataka, supplierBillNumber: 'KC-7790', notes: 'Mixed purchase with staff welfare items',
      lines: [{ itemId: gadget, quantity: '2', rate: '200.00', taxRateId: r12 }, { itemId: software, hsnCode: '997331', quantity: '1', rate: '300.00', taxRateId: r18 }] },
    { key: 'A6', flow: 'draft', supplierId: mehta, supplierBillNumber: 'MS/2026/101', notes: 'Same supplier bill number as a posted bill (shows the warning)',
      lines: [{ itemId: widget, quantity: '1', rate: '100.00', taxRateId: r18 }] },
  ];
  let created = 0;
  for (const spec of specs) created += await run(client, companyId, date, operator, manager, spec);
  return created;
}

async function seedCompanyD(client: PoolClient, companyId: string, owner: Actor, accountant: Actor): Promise<number> {
  const date = await today(client);
  const r18 = await taxRateId(client, companyId, '18');
  const supplier = await ensureParty(client, companyId, owner, { name: 'Pune Office Supplies', partyType: 'supplier', stateCode: '27', gstin: '27AABCP1234Q1Z7' });
  const item = await ensureItem(client, companyId, owner, { name: 'Demo Showroom Item', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '25', openingStockRate: '200' });
  return run(client, companyId, date, accountant, null, {
    key: 'D1', flow: 'submitted', supplierId: supplier, supplierBillNumber: 'POS-311', notes: 'Showroom stock awaiting the owner',
    lines: [{ itemId: item, quantity: '3', rate: '180.00', taxRateId: r18 }],
  });
}
