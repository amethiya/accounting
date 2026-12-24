import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import type * as review from '../../modules/review/review.service.js';
import * as agents from '../../modules/sales/sales.agents.service.js';
import * as conversions from '../../modules/sales/sales.conversions.service.js';
import * as core from '../../modules/sales/sales.documents.service.js';
import { INVOICE_SPEC, post as postInvoice } from '../../modules/sales/sales.invoices.service.js';
import * as orders from '../../modules/sales/sales.orders.service.js';
import '../../modules/sales/sales.orders.review.js';
import * as packing from '../../modules/sales/sales.packing.service.js';
import * as settings from '../../modules/settings/settings.service.js';

/**
 * T-1304 demo quotations, orders and challans, written ENTIRELY through service functions (settings,
 * the sales order, conversion and invoice services) in a widened (platform) session on the owner
 * connection, like `seed-sales.ts`. Company A only:
 *   - `sales_orders` and `delivery_challans` switched on;
 *   - quotation QT1 for Sharma Traders, issued by demo-sales-user and ACCEPTED by converting it into a
 *     sales order; the order is issued and PARTLY delivered by one issued challan (half of the first
 *     line, stock out of the default godown), and that challan is invoiced by a POSTED invoice (the
 *     invoice writes no second stock-out);
 *   - an issued, still-open quotation whose validity has passed (shows as expired);
 *   - a draft quotation by demo-sales-user;
 *   - an agent who brought the posted invoice, and a fourth quotation turned into an issued proforma invoice with a
 *     packing list.
 * Idempotent: the three quotations carry a fixed idempotency key and the conversion chain runs only
 * when QT1 is new. Needs `seed-sales.ts` to have run first (customers, items, GSTIN).
 */

const KEY = 'seed-sales-orders';

interface Actor {
  userId: string;
  roleSlug: string;
}

export async function seedSalesOrdersDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const { rows } = await pool.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`);
  const companyA = rows[0]?.id;
  if (!companyA) throw new Error('Seed sales orders: "Demo Company A" was not found; run the demo seed first.');
  const salesA: Actor = { userId: await userIdOf(db, 'sales-user'), roleSlug: 'sales-user' };
  const ownerA: Actor = { userId: await userIdOf(db, 'business-owner'), roleSlug: 'business-owner' };

  const client = await pool.connect();
  let documents = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit, review and sales tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      documents = await seedCompanyA(client, companyA, salesA, ownerA);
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
  if (!v) throw new Error(`Seed sales orders: expected a row for "${sql.slice(0, 60)}".`);
  return v;
}

async function seedCompanyA(client: PoolClient, companyId: string, sales: Actor, owner: Actor): Promise<number> {
  const salesCtx = ctxOf(client, companyId, sales);
  const ownerCtx = ctxOf(client, companyId, owner);

  const settingsCtx = { client, companyId, actor: { userId: owner.userId } };
  const view = await settings.getSettings(settingsCtx);
  const off = ['sales_orders', 'delivery_challans', 'proforma_invoices', 'sales_agents'].filter((k) => !view.features.find((f) => f.key === k)?.enabled);
  if (off.length > 0) await settings.putFeatures(settingsCtx, { expectedVersion: view.version, features: off.map((key) => ({ key, enabled: true })) });

  const today = await one(client, "SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS v", []);
  const day = (offset: number): Promise<string> => one(client, "SELECT (($1::date + $2::int))::text AS v", [today, offset]);
  const customer = await one(client, `SELECT id::text AS v FROM parties WHERE company_id = $1 AND name = 'Sharma Traders'`, [companyId]);
  const widget = await one(client, `SELECT id::text AS v FROM items WHERE company_id = $1 AND name = 'Demo Widget'`, [companyId]);
  const gadget = await one(client, `SELECT id::text AS v FROM items WHERE company_id = $1 AND name = 'Demo Gadget'`, [companyId]);
  const r18 = await one(client, `SELECT id::text AS v FROM tax_rates WHERE company_id = $1 AND rate = 18 AND status = 'active' ORDER BY created_at LIMIT 1`, [companyId]);
  const r12 = await one(client, `SELECT id::text AS v FROM tax_rates WHERE company_id = $1 AND rate = 12 AND status = 'active' ORDER BY created_at LIMIT 1`, [companyId]);

  let documents = 0;

  // QT1: issued, then the chain quotation -> order -> challan -> invoice.
  const qt1 = await core.createDraft(
    salesCtx,
    orders.QUOTATION_SPEC,
    {
      date: today,
      customerId: customer,
      validUntil: await day(30),
      customerReference: 'SEED-QT1',
      notes: 'Widgets and gadgets for the Pune branch',
      lines: [
        { itemId: widget, quantity: '10', rate: '150.00', taxRateId: r18 },
        { itemId: gadget, quantity: '4', rate: '300.00', taxRateId: r12 },
      ],
    },
    { idempotency: idem('QT1') },
  );
  if (!qt1.replayed) {
    documents += 1;
    await orders.issue(salesCtx, orders.QUOTATION_SPEC, qt1.id, { expectedVersion: 1 });

    const toOrder = await conversions.convert(salesCtx, { targetType: 'sales_order', sources: [{ documentId: qt1.id }] });
    await orders.issue(salesCtx, orders.SALES_ORDER_SPEC, toOrder.id, { expectedVersion: 1 });
    documents += 1;

    // Half of the first line is delivered: one challan, issued by the owner (it moves stock).
    const order = await core.getDetail(ownerCtx, orders.SALES_ORDER_SPEC, toOrder.id);
    const first = order.lines[0]!;
    const toChallan = await conversions.convert(ownerCtx, {
      targetType: 'delivery_challan',
      sources: [{ documentId: toOrder.id, lines: [{ lineId: first.id, quantity: '5.0000' }] }],
    });
    await orders.issue(ownerCtx, orders.CHALLAN_SPEC, toChallan.id, { expectedVersion: 1 });
    documents += 1;

    // The challan is invoiced and the invoice posted: no second stock-out (Q-INV-06 A).
    const toInvoice = await conversions.convert(ownerCtx, { targetType: 'sales_invoice', sources: [{ documentId: toChallan.id }] });
    await postInvoice(ownerCtx, toInvoice.id, { expectedVersion: 1 });
    const agent = await agents.create(ownerCtx, { name: 'Ravi Mehta', phone: '98200 11223', email: null, commissionPercent: '2.5', notes: null, status: 'active' });
    const posted = await core.getDetail(ownerCtx, INVOICE_SPEC, toInvoice.id);
    await agents.setInvoiceAgent(ownerCtx, toInvoice.id, { expectedVersion: posted.version, agentId: agent.id });
    documents += 1;
  }

  // An issued quotation that is still open past its validity date: shows as expired.
  const expired = await core.createDraft(
    salesCtx,
    orders.QUOTATION_SPEC,
    {
      date: await day(-20),
      customerId: customer,
      validUntil: await day(-5),
      customerReference: 'SEED-QT2',
      notes: 'Quote that was never answered',
      lines: [{ itemId: widget, quantity: '2', rate: '150.00', taxRateId: r18 }],
    },
    { idempotency: idem('QT2') },
  );
  if (!expired.replayed) {
    documents += 1;
    await orders.issue(salesCtx, orders.QUOTATION_SPEC, expired.id, { expectedVersion: 1 });
  }

  // A quotation billed ahead of the sale: an issued proforma invoice, packed in five cartons.
  const ahead = await core.createDraft(
    salesCtx,
    orders.QUOTATION_SPEC,
    {
      date: today,
      customerId: customer,
      validUntil: await day(30),
      customerReference: 'SEED-QT4',
      notes: 'Payment before dispatch',
      lines: [
        { itemId: widget, quantity: '40', rate: '150.00', taxRateId: r18 },
        { itemId: gadget, quantity: '10', rate: '300.00', taxRateId: r12 },
      ],
    },
    { idempotency: idem('QT4') },
  );
  if (!ahead.replayed) {
    documents += 2;
    await orders.issue(salesCtx, orders.QUOTATION_SPEC, ahead.id, { expectedVersion: 1 });
    const proforma = await conversions.convert(salesCtx, { targetType: 'proforma_invoice', sources: [{ documentId: ahead.id }] });
    await orders.issue(salesCtx, orders.PROFORMA_SPEC, proforma.id, { expectedVersion: 1 });
    const { lines } = await packing.get(ownerCtx, proforma.id);
    const carton = { packageType: 'carton', lengthCm: '60', widthCm: '40', heightCm: '40' } as const;
    await packing.save(ownerCtx, proforma.id, {
      expectedVersion: 0,
      notes: 'Keep dry',
      boxes: [
        { ...carton, boxFrom: 1, boxTo: 4, netWeightKg: '12.5', grossWeightKg: '13.2', marks: 'WIDGETS', items: [{ lineId: lines[0]!.lineId, quantity: '10' }] },
        { ...carton, boxFrom: 5, boxTo: 5, netWeightKg: '8', grossWeightKg: '8.6', marks: null, items: [{ lineId: lines[1]!.lineId, quantity: '10' }] },
      ],
    });
  }

  // A draft quotation by the sales user.
  const draft = await core.createDraft(
    salesCtx,
    orders.QUOTATION_SPEC,
    {
      date: today,
      customerId: customer,
      customerReference: 'SEED-QT3',
      notes: 'Draft quote, not yet sent',
      lines: [{ itemId: gadget, quantity: '1', rate: '300.00', taxRateId: r12 }],
    },
    { idempotency: idem('QT3') },
  );
  if (!draft.replayed) documents += 1;

  return documents;
}
