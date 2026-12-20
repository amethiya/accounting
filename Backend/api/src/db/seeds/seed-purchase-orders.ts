import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as bills from '../../modules/purchase/purchase.bills.service.js';
import * as conversions from '../../modules/purchase/purchase.conversions.service.js';
import * as core from '../../modules/purchase/purchase.documents.service.js';
import * as orders from '../../modules/purchase/purchase.orders.service.js';
import '../../modules/purchase/purchase.orders.review.js';
import type * as review from '../../modules/review/review.service.js';
import * as settings from '../../modules/settings/settings.service.js';

/**
 * T-1404 demo purchase orders, written ENTIRELY through service functions (settings, the purchase
 * order, conversion and bill services) in a widened (platform) session on the owner connection, like
 * `seed-purchase.ts`. Company A only:
 *   - `purchase_orders` switched on;
 *   - PO1 to "Mehta Steel Suppliers", issued by demo-data-entry-operator and PARTLY billed: 6 of the
 *     10 units of its first line were converted into a bill that the owner posted;
 *   - PO2 to "Karnataka Components Pvt Ltd", issued and still open;
 *   - PO3 to "Mehta Steel Suppliers", issued, then CLOSED with a reason (the supplier will not deliver);
 *   - PO4, a draft by demo-data-entry-operator.
 * Idempotent: every order carries a fixed idempotency key and the conversion chain runs only when PO1
 * is new. Needs `seed-purchase.ts` to have run first (suppliers, items).
 */

const KEY = 'seed-purchase-orders';

interface Actor {
  userId: string;
  roleSlug: string;
}

export async function seedPurchaseOrdersDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const { rows } = await pool.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
  const companyA = rows[0]?.id;
  if (!companyA) throw new Error('Seed purchase orders: "Demo Company A" was not found; run the demo seed first.');
  const operatorA: Actor = { userId: await userIdOf(db, 'data-entry-operator'), roleSlug: 'data-entry-operator' };
  const ownerA: Actor = { userId: await userIdOf(db, 'business-owner'), roleSlug: 'business-owner' };

  const client = await pool.connect();
  let documents = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit, review and purchase tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      documents = await seedCompanyA(client, companyA, operatorA, ownerA);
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
  return { documents };
}

function ctxOf(client: PoolClient, companyId: string, actor: Actor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: { scopeType: 'company', scopeId: companyId },
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

const idem = (key: string) => ({ key: `${KEY}:${key}`, hash: createHash('sha256').update(`${KEY}:${key}`).digest('hex') });

async function one(client: PoolClient, sql: string, params: unknown[]): Promise<string> {
  const { rows } = await client.query<{ v: string | null }>(sql, params);
  const v = rows[0]?.v;
  if (!v) throw new Error(`Seed purchase orders: expected a row for "${sql.slice(0, 60)}".`);
  return v;
}

async function seedCompanyA(client: PoolClient, companyId: string, operator: Actor, owner: Actor): Promise<number> {
  const operatorCtx = ctxOf(client, companyId, operator);
  const ownerCtx = ctxOf(client, companyId, owner);

  const settingsCtx = { client, companyId, actor: { userId: owner.userId } };
  const view = await settings.getSettings(settingsCtx);
  if (!view.features.find((f) => f.key === 'purchase_orders')?.enabled) {
    await settings.putFeatures(settingsCtx, { expectedVersion: view.version, features: [{ key: 'purchase_orders', enabled: true }] });
  }

  const today = await one(client, "SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS v", []);
  const day = (offset: number): Promise<string> => one(client, 'SELECT (($1::date + $2::int))::text AS v', [today, offset]);
  const party = (name: string): Promise<string> => one(client, 'SELECT id::text AS v FROM parties WHERE company_id = $1 AND name = $2', [companyId, name]);
  const item = (name: string): Promise<string> => one(client, 'SELECT id::text AS v FROM items WHERE company_id = $1 AND name = $2', [companyId, name]);
  const rate = (pct: number): Promise<string> =>
    one(client, "SELECT id::text AS v FROM tax_rates WHERE company_id = $1 AND rate = $2 AND status = 'active' ORDER BY created_at LIMIT 1", [companyId, pct]);
  const mehta = await party('Mehta Steel Suppliers');
  const karnataka = await party('Karnataka Components Pvt Ltd');
  const widget = await item('Demo Widget');
  const gadget = await item('Demo Gadget');
  const r18 = await rate(18);
  const r12 = await rate(12);

  let documents = 0;

  // PO1: issued by the operator, then 6 of 10 units of line 1 billed through a posted bill.
  const po1 = await core.createDraft(
    operatorCtx,
    orders.PURCHASE_ORDER_SPEC,
    {
      date: today,
      supplierId: mehta,
      expectedDate: await day(14),
      supplierReference: 'SEED-PO1',
      notes: 'Widgets and gadgets for restocking',
      terms: 'Delivery to the main godown. Payment within 30 days of the bill.',
      lines: [
        { itemId: widget, quantity: '10', rate: '100.00', taxRateId: r18 },
        { itemId: gadget, quantity: '4', rate: '200.00', taxRateId: r12 },
      ],
    },
    { idempotency: idem('PO1') },
  );
  if (!po1.replayed) {
    documents += 1;
    await orders.issue(operatorCtx, po1.id, { expectedVersion: 1 });

    const order = await core.getDetail(ownerCtx, orders.PURCHASE_ORDER_SPEC, po1.id);
    const first = order.lines[0]!;
    const converted = await conversions.convert(ownerCtx, { sources: [{ documentId: po1.id, lines: [{ lineId: first.id, quantity: '6.0000' }] }] });
    const draft = await core.getDetail(ownerCtx, bills.BILL_SPEC, converted.id);
    await core.updateDraft(
      ownerCtx,
      bills.BILL_SPEC,
      converted.id,
      {
        date: draft.date,
        supplierId: draft.supplier.id,
        placeOfSupply: draft.placeOfSupply,
        supplierBillNumber: 'MS/2026/PO-1',
        supplierBillDate: draft.date,
        notes: draft.notes,
        lines: draft.lines.map((l) => ({
          itemId: l.item.id,
          quantity: l.quantity ?? '0',
          rate: l.rate ?? '0',
          discount: l.discount,
          taxRateId: l.taxRate.id,
          reverseCharge: l.reverseCharge,
          itcEligibility: l.itcEligibility,
          sourceLineId: l.source?.lineId ?? null,
        })),
      },
      draft.version,
    );
    await bills.post(ownerCtx, converted.id, { expectedVersion: draft.version + 1 });
    documents += 1;
  }

  // PO2: issued and still open.
  const po2 = await core.createDraft(
    operatorCtx,
    orders.PURCHASE_ORDER_SPEC,
    {
      date: today,
      supplierId: karnataka,
      expectedDate: await day(21),
      supplierReference: 'SEED-PO2',
      notes: 'Gadgets, open order',
      lines: [{ itemId: gadget, quantity: '8', rate: '200.00', taxRateId: r12 }],
    },
    { idempotency: idem('PO2') },
  );
  if (!po2.replayed) {
    documents += 1;
    await orders.issue(operatorCtx, po2.id, { expectedVersion: 1 });
  }

  // PO3: issued, then closed with a reason.
  const po3 = await core.createDraft(
    operatorCtx,
    orders.PURCHASE_ORDER_SPEC,
    {
      date: await day(-30),
      supplierId: mehta,
      supplierReference: 'SEED-PO3',
      notes: 'Order the supplier could not fulfil',
      lines: [{ itemId: widget, quantity: '20', rate: '98.00', taxRateId: r18 }],
    },
    { idempotency: idem('PO3') },
  );
  if (!po3.replayed) {
    documents += 1;
    await orders.issue(operatorCtx, po3.id, { expectedVersion: 1 });
    await orders.closeOrder(ownerCtx, po3.id, { expectedVersion: 2, reason: 'Supplier discontinued the item and will not deliver.' });
  }

  // PO4: a draft by the operator.
  const po4 = await core.createDraft(
    operatorCtx,
    orders.PURCHASE_ORDER_SPEC,
    {
      date: today,
      supplierId: karnataka,
      supplierReference: 'SEED-PO4',
      notes: 'Draft order, not yet sent',
      lines: [{ itemId: widget, quantity: '5', rate: '100.00', taxRateId: r18 }],
    },
    { idempotency: idem('PO4') },
  );
  if (!po4.replayed) documents += 1;

  return documents;
}
