import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as expenses from '../../modules/expenses/expenses.documents.service.js';
import '../../modules/expenses/expenses.review-adapter.js';
import * as masters from '../../modules/masters/masters.service.js';
import { BILL_SPEC } from '../../modules/purchase/purchase.bills.service.js';
import * as debitNotes from '../../modules/purchase/purchase.debit-notes.service.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
import * as purchaseCore from '../../modules/purchase/purchase.documents.service.js';
import '../../modules/purchase/purchase.review-adapter.js';
import * as review from '../../modules/review/review.service.js';
import * as creditNotes from '../../modules/sales/sales.credit-notes.service.js';
import '../../modules/sales/sales.credit-notes.review.js';
import * as core from '../../modules/sales/sales.documents.service.js';
import { INVOICE_SPEC, voidInvoice } from '../../modules/sales/sales.invoices.service.js';
import '../../modules/sales/sales.review-adapter.js';

/**
 * T-1901 D2/D5: the platform GST rules and the UQC list. Idempotent (ON CONFLICT DO NOTHING on both primary keys),
 * so a re-run leaves the same row counts and never touches a value the platform team added through the admin page.
 * `created_by` is the seeded Super Admin, or the one given (src/scripts/setup.ts, on a server without demo data). Runs on the owner connection (the rules table is platform data).
 */

const PRODUCT = 'Product default; confirm against the current notification.';

const RULES: { key: string; effectiveFrom: string; value: string; note: string }[] = [
  { key: 'b2cl_invoice_threshold', effectiveFrom: '2017-07-01', value: '250000.00', note: 'Inter-state B2C invoice value above which GSTR-1 reports the invoice individually (B2CL); original limit from the start of GST.' },
  { key: 'b2cl_invoice_threshold', effectiveFrom: '2024-08-01', value: '100000.00', note: 'B2CL invoice value limit reduced from the August 2024 tax period by CBIC notification.' },
  { key: 'credit_note_deadline', effectiveFrom: '2017-07-01', value: '09-30', note: 'Section 34(2) CGST Act: credit note by 30 September following the end of the financial year (original rule).' },
  { key: 'credit_note_deadline', effectiveFrom: '2022-10-01', value: '11-30', note: 'Section 34(2) CGST Act as amended by the Finance Act 2022: 30 November following the end of the financial year.' },
  { key: 'itc_deadline', effectiveFrom: '2017-07-01', value: '09-30', note: 'Section 16(4) CGST Act: input tax credit by 30 September following the end of the financial year (original rule).' },
  { key: 'itc_deadline', effectiveFrom: '2022-10-01', value: '11-30', note: 'Section 16(4) CGST Act as amended by the Finance Act 2022: 30 November following the end of the financial year.' },
  { key: 'hsn_min_digits_upto_5cr', effectiveFrom: '2021-04-01', value: '4', note: 'Minimum HSN digits in GSTR-1 for annual turnover up to Rs 5 crore (notification 78/2020-Central Tax).' },
  { key: 'hsn_min_digits_above_5cr', effectiveFrom: '2021-04-01', value: '6', note: 'Minimum HSN digits in GSTR-1 for annual turnover above Rs 5 crore (notification 78/2020-Central Tax).' },
  { key: 'itc_match_tolerance', effectiveFrom: '2017-07-01', value: '1.00', note: 'Per tax head, in rupees, within which books and GSTR-2B amounts count as matching. A product setting, not a statutory number.' },
  { key: 'gstr1_offline_schema_version', effectiveFrom: '2017-07-01', value: 'GST3.0.4', note: 'Version string written to the GSTR-1 offline-tool JSON; update when the portal changes it.' },
  { key: 'hsn_b2b_b2c_split_from', effectiveFrom: '2017-07-01', value: '2025-05', note: 'First tax period (YYYY-MM) from which the HSN summary is reported separately for B2B and B2C supplies. ' + PRODUCT },
  // T-1908 D6: due day of the month after the period.
  { key: 'gstr1_due_day_monthly', effectiveFrom: '2017-07-01', value: '11', note: 'GSTR-1 monthly: due on the 11th of the following month (rule 59 CGST Rules).' },
  { key: 'gstr1_due_day_quarterly', effectiveFrom: '2017-07-01', value: '13', note: 'GSTR-1 under the quarterly scheme (QRMP): due on the 13th of the month after the quarter.' },
  { key: 'gstr3b_due_day_monthly', effectiveFrom: '2017-07-01', value: '20', note: 'GSTR-3B monthly: due on the 20th of the following month.' },
  { key: 'gstr3b_due_day_quarterly', effectiveFrom: '2017-07-01', value: '22', note: 'GSTR-3B under the quarterly scheme: due on the 22nd of the month after the quarter. State-group variations of the quarterly 3B due date (22/24) not modelled; product default.' },
  // T-5803: the yearly return.
  { key: 'gstr9_due', effectiveFrom: '2017-07-01', value: '12-31', note: 'GSTR-9: due on 31 December after the end of the financial year (section 44 CGST Act, rule 80 CGST Rules). Extensions of earlier years are not listed.' },
  { key: 'gstr9_turnover_limit', effectiveFrom: '2017-07-01', value: '20000000.00', note: 'Aggregate turnover up to Rs 2 crore need not file GSTR-9: yearly notifications for earlier years, notification 15/2025-Central Tax from FY 2024-25.' },
  { key: 'gstr9c_turnover_limit', effectiveFrom: '2017-07-01', value: '20000000.00', note: 'GSTR-9C above Rs 2 crore of aggregate turnover for FY 2017-18.' },
  { key: 'gstr9c_turnover_limit', effectiveFrom: '2018-04-01', value: '50000000.00', note: 'GSTR-9C above Rs 5 crore of aggregate turnover from FY 2018-19 (rule 80(3) CGST Rules).' },
  { key: 'eway_bill_threshold', effectiveFrom: '2018-04-01', value: '50000.00', note: 'E-way bill needed for goods worth more than Rs 50,000 (rule 138(1) CGST Rules).' },
  // T-7102: e-invoices.
  { key: 'einvoice_turnover_limit', effectiveFrom: '2023-08-01', value: '50000000.00', note: 'E-invoices for yearly turnover above Rs 5 crore in any year from 2017-18 (notification 10/2023-Central Tax).' },
  { key: 'einvoice_late_turnover', effectiveFrom: '2023-11-01', value: '1000000000.00', note: 'Turnover from which e-invoices must be made within the time limit: Rs 100 crore.' },
  { key: 'einvoice_late_turnover', effectiveFrom: '2025-04-01', value: '100000000.00', note: 'Turnover from which e-invoices must be made within the time limit: Rs 10 crore.' },
  { key: 'einvoice_late_days', effectiveFrom: '2023-11-01', value: '30', note: 'Days from the document date to make an e-invoice, for the larger businesses.' },
  { key: 'einvoice_cancel_hours', effectiveFrom: '2020-10-01', value: '24', note: 'Hours in which the government site cancels an e-invoice.' },
];

const UQC: [string, string][] = [
  ['BAG', 'BAGS'], ['BAL', 'BALE'], ['BDL', 'BUNDLES'], ['BKL', 'BUCKLES'], ['BOU', 'BILLIONS OF UNITS'], ['BOX', 'BOX'],
  ['BTL', 'BOTTLES'], ['BUN', 'BUNCHES'], ['CAN', 'CANS'], ['CBM', 'CUBIC METERS'], ['CCM', 'CUBIC CENTIMETERS'],
  ['CMS', 'CENTIMETERS'], ['CTN', 'CARTONS'], ['DOZ', 'DOZENS'], ['DRM', 'DRUMS'], ['GGK', 'GREAT GROSS'],
  ['GMS', 'GRAMMES'], ['GRS', 'GROSS'], ['GYD', 'GROSS YARDS'], ['KGS', 'KILOGRAMS'], ['KLR', 'KILOLITRE'],
  ['KME', 'KILOMETRE'], ['LTR', 'LITRES'], ['MLT', 'MILLILITRE'], ['MTR', 'METERS'], ['MTS', 'METRIC TON'],
  ['NOS', 'NUMBERS'], ['OTH', 'OTHERS'], ['PAC', 'PACKS'], ['PCS', 'PIECES'], ['PRS', 'PAIRS'], ['QTL', 'QUINTAL'],
  ['ROL', 'ROLLS'], ['SET', 'SETS'], ['SQF', 'SQUARE FEET'], ['SQM', 'SQUARE METERS'], ['SQY', 'SQUARE YARDS'],
  ['TBS', 'TABLETS'], ['TGM', 'TEN GROSS'], ['THD', 'THOUSANDS'], ['TON', 'TONNES'], ['TUB', 'TUBES'],
  ['UGS', 'US GALLONS'], ['UNT', 'UNITS'], ['YDS', 'YARDS'],
];

export async function seedGst(db: SeedDb, pool: Pool, createdBy?: string): Promise<{ rules: number; uqc: number }> {
  const adminId = createdBy ?? (await userIdOf(db, 'super-admin'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const r of RULES) {
      await client.query(
        `INSERT INTO gst_rules (key, effective_from, value, note, created_by) VALUES ($1, $2::date, $3, $4, $5)
         ON CONFLICT (key, effective_from) DO NOTHING`,
        [r.key, r.effectiveFrom, r.value, r.note, adminId],
      );
    }
    for (const [code, description] of UQC) {
      await client.query(
        `INSERT INTO gst_uqc_codes (code, description, kind) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
        [code, description, code === 'OTH' ? 'other' : 'quantity'],
      );
    }
    const rules = await client.query<{ n: string }>('SELECT count(*) AS n FROM gst_rules');
    const uqc = await client.query<{ n: string }>('SELECT count(*) AS n FROM gst_uqc_codes');
    await client.query('COMMIT');
    return { rules: Number(rules.rows[0]!.n), uqc: Number(uqc.rows[0]!.n) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

// ------------------------------------------------------------------------------------------------
// T-1902: a small GSTR-1 data set on Demo Company A for September 2026, written ENTIRELY through the sales
// services (posting runs through accountingService.postVoucher), like seed-sales.ts. Idempotent: each invoice
// has a fixed idempotency key, each credit note a fixed reason text.
// ------------------------------------------------------------------------------------------------

const GKEY = 'seed-gst1902';
const SEP = '2026-09';

interface GActor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

function gctx(client: PoolClient, companyId: string, actor: GActor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

export async function seedGstWorkingDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed GST working: "${name}" was not found; run the demo and sales seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyId = await idOf('Demo Company A', 'companies');
  const sales: GActor = { userId: await userIdOf(db, 'sales-user'), roleSlug: 'sales-user', via: { scopeType: 'company', scopeId: companyId } };
  const owner: GActor = { userId: await userIdOf(db, 'business-owner'), roleSlug: 'business-owner', via: { scopeType: 'company', scopeId: companyId } };
  const manager: GActor = { userId: await userIdOf(db, 'ca-manager'), roleSlug: 'ca-manager', via: { scopeType: 'ca_firm', scopeId: firmId } };

  const client = await pool.connect();
  let created = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      created = await seedSeptember(client, companyId, sales, owner, manager);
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
  return { documents: created };
}

async function rateId(client: PoolClient, companyId: string, rate: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    'SELECT id FROM tax_rates WHERE company_id = $1 AND rate = $2::numeric AND status = $3 ORDER BY created_at LIMIT 1',
    [companyId, rate, 'active'],
  );
  if (!rows[0]) throw new Error(`Seed GST working: no active ${rate}% tax rate.`);
  return rows[0].id;
}

async function seedSeptember(client: PoolClient, companyId: string, salesUser: GActor, owner: GActor, manager: GActor): Promise<number> {
  const maker = gctx(client, companyId, salesUser);
  const reviewer = gctx(client, companyId, manager);
  const r18 = await rateId(client, companyId, '18');
  const r12 = await rateId(client, companyId, '12');
  const r0 = await rateId(client, companyId, '0');
  const found = async (table: 'parties' | 'items', name: string): Promise<string | null> =>
    (await client.query<{ id: string }>(`SELECT id FROM ${table} WHERE company_id = $1 AND name = $2`, [companyId, name])).rows[0]?.id ?? null;
  const party = async (body: Parameters<typeof masters.createParty>[2]): Promise<string> =>
    (await found('parties', body.name)) ?? (await masters.createParty(client, companyId, body, { userId: owner.userId })).id;
  const item = async (body: Parameters<typeof masters.createItem>[2]): Promise<string> =>
    (await found('items', body.name)) ?? (await masters.createItem(client, companyId, body, { userId: owner.userId })).id;

  const sharma = await party({ name: 'Sharma Traders', partyType: 'customer', stateCode: '27', gstin: '27AABCS1429B1Z1', creditDays: 30 });
  const bengaluru = await party({ name: 'Bengaluru Retail Pvt Ltd', partyType: 'customer', stateCode: '29', gstin: '29AABCB5055K1Z6', creditDays: 15, creditLimit: '10000.00' });
  const walkIn = await party({ name: 'Walk-in Customer', partyType: 'customer', stateCode: '27' });
  const delhi = await party({ name: 'Delhi Consumer Direct', partyType: 'customer', stateCode: '07' });
  const overseas = await party({ name: 'Overseas Buyer', partyType: 'customer', stateCode: '27' });
  const widget = await item({ name: 'Demo Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '100', openingStockRate: '50' });
  const gadget = await item({ name: 'Demo Gadget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '60', openingStockRate: '120' });
  const maintenance = await item({ name: 'Annual Maintenance', itemType: 'service', unit: 'NOS', taxRateId: r18 });

  type L = { itemId: string; hsnCode?: string; quantity: string; rate: string; taxRateId: string };
  const invoice = async (key: string, date: string, customerId: string, lines: L[], flow: 'posted' | 'voided', placeOfSupply?: string): Promise<string> => {
    const made = await core.createDraft(
      maker,
      INVOICE_SPEC,
      { date, customerId, ...(placeOfSupply ? { placeOfSupply } : {}), notes: `GSTR-1 seed ${key}`, lines: lines.map((l) => ({ ...l, discount: null })) },
      { idempotency: { key: `${GKEY}:${key}`, hash: createHash('sha256').update(`${GKEY}:${key}`).digest('hex') } },
    );
    if (made.replayed) return made.id;
    const header = await core.getDetail(maker, INVOICE_SPEC, made.id);
    const submitted = await review.submit(maker, { documentType: 'sales_invoice', documentId: made.id, documentVersion: header.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    if (flow === 'voided') {
      const posted = await core.getDetail(gctx(client, companyId, owner), INVOICE_SPEC, made.id);
      await voidInvoice(gctx(client, companyId, owner), made.id, { expectedVersion: posted.version, reason: 'Seed: raised in error, cancelled.' });
    }
    return made.id;
  };
  const count = async (): Promise<number> =>
    Number((await client.query<{ n: string }>('SELECT count(*) AS n FROM sales_documents WHERE company_id = $1', [companyId])).rows[0]!.n);
  const before = await count();

  const b2b1 = await invoice('S1', `${SEP}-03`, sharma, [
    { itemId: widget, quantity: '10', rate: '150.00', taxRateId: r18 },
    { itemId: maintenance, hsnCode: '998719', quantity: '1', rate: '2500.00', taxRateId: r18 },
  ], 'posted');
  await invoice('S2', `${SEP}-05`, bengaluru, [
    { itemId: gadget, quantity: '4', rate: '300.00', taxRateId: r12 },
    { itemId: widget, quantity: '6', rate: '100.00', taxRateId: r0 },
  ], 'posted');
  await invoice('S3', `${SEP}-08`, delhi, [{ itemId: maintenance, hsnCode: '998719', quantity: '1', rate: '150000.00', taxRateId: r18 }], 'posted');
  const b2c = await invoice('S4', `${SEP}-10`, walkIn, [{ itemId: widget, quantity: '5', rate: '150.00', taxRateId: r18 }], 'posted');
  await invoice('S5', `${SEP}-12`, walkIn, [{ itemId: gadget, quantity: '3', rate: '300.00', taxRateId: r12 }], 'posted');
  await invoice('S6', `${SEP}-15`, overseas, [{ itemId: widget, quantity: '8', rate: '200.00', taxRateId: r18 }], 'posted', '96');
  await invoice('S7', `${SEP}-17`, sharma, [{ itemId: widget, quantity: '1', rate: '150.00', taxRateId: r18 }], 'voided');
  // The late-credit-note case (Q-GST-16) needs a posted 2024-25 invoice. Company A's books start on 2025-04-01 and the
  // start cannot move once a voucher exists (BKA07), so the case is seeded only when the books reach back that far.
  const startRow = await client.query<{ d: string }>('SELECT books_start_date::text AS d FROM accounting_settings WHERE company_id = $1', [companyId]);
  const lateCase = (startRow.rows[0]?.d ?? '9999-12-31') <= '2025-02-10';
  const old = lateCase
    ? await invoice('S0', '2025-02-10', sharma, [{ itemId: maintenance, hsnCode: '998719', quantity: '1', rate: '5000.00', taxRateId: r18 }], 'posted')
    : null;

  const note = async (key: string, invoiceId: string, date: string, kind: 'return' | 'adjustment', reason: string): Promise<void> => {
    if ((await client.query('SELECT 1 FROM sales_documents WHERE company_id = $1 AND doc_type = $2 AND reason = $3', [companyId, 'credit_note', reason])).rows[0]) return;
    const { id } = await creditNotes.createFromInvoice(maker, invoiceId, { kind });
    const draft = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    const invoiceFirst = (await core.getDetail(maker, INVOICE_SPEC, invoiceId)).lines[0]!;
    await creditNotes.updateDraft(
      maker,
      id,
      kind === 'return'
        ? { date, kind, reason, lines: [{ sourceLineId: draft.lines[0]!.source!.lineId, quantity: '1' }] }
        : { date, kind, reason, lines: [{ sourceLineId: invoiceFirst.id, amount: '100.00' }] },
      draft.version,
    );
    const ready = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    const submitted = await review.submit(maker, { documentType: 'credit_note', documentId: id, documentVersion: ready.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    void key;
  };
  await note('C1', b2b1, `${SEP}-20`, 'return', 'Seed GSTR-1: one widget returned by the registered customer.');
  await note('C2', b2c, `${SEP}-21`, 'return', 'Seed GSTR-1: one widget returned by a walk-in customer.');
  if (old) await note('C3', old, `${SEP}-22`, 'adjustment', 'Seed GSTR-1: late price adjustment on a 2024-25 invoice.');
  return (await count()) - before;
}

// ------------------------------------------------------------------------------------------------
// T-1906: September 2026 (and one July 2026) INWARD documents on Demo Company A for the GSTR-2B to books ITC match,
// written ENTIRELY through the purchase and expenses services. Idempotent: each bill/expense has a fixed
// idempotency key, the debit note a fixed reason text.
// ------------------------------------------------------------------------------------------------

const IKEY = 'seed-gst1906';
const ITC_NOTE_RETURN = 'Seed GSTR-2B: two widgets returned to Mehta Steel.';

export async function seedGstInwardDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed GST inward: "${name}" was not found; run the demo and purchase seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyId = await idOf('Demo Company A', 'companies');
  const operator: GActor = { userId: await userIdOf(db, 'data-entry-operator'), roleSlug: 'data-entry-operator', via: { scopeType: 'company', scopeId: companyId } };
  const owner: GActor = { userId: await userIdOf(db, 'business-owner'), roleSlug: 'business-owner', via: { scopeType: 'company', scopeId: companyId } };
  const manager: GActor = { userId: await userIdOf(db, 'ca-manager'), roleSlug: 'ca-manager', via: { scopeType: 'ca_firm', scopeId: firmId } };

  const client = await pool.connect();
  let created = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      created = await seedInward(client, companyId, operator, owner, manager);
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
  return { documents: created };
}

async function seedInward(client: PoolClient, companyId: string, operator: GActor, owner: GActor, manager: GActor): Promise<number> {
  const maker = gctx(client, companyId, operator);
  const reviewer = gctx(client, companyId, manager);
  const r18 = await rateId(client, companyId, '18');
  const r12 = await rateId(client, companyId, '12');
  const r5 = await rateId(client, companyId, '5');
  const found = async (table: 'parties' | 'items', name: string): Promise<string | null> =>
    (await client.query<{ id: string }>(`SELECT id FROM ${table} WHERE company_id = $1 AND name = $2`, [companyId, name])).rows[0]?.id ?? null;
  const party = async (body: Parameters<typeof masters.createParty>[2]): Promise<string> =>
    (await found('parties', body.name)) ?? (await masters.createParty(client, companyId, body, { userId: owner.userId })).id;
  const item = async (body: Parameters<typeof masters.createItem>[2]): Promise<string> =>
    (await found('items', body.name)) ?? (await masters.createItem(client, companyId, body, { userId: owner.userId })).id;

  const mehta = await party({ name: 'Mehta Steel Suppliers', partyType: 'supplier', stateCode: '27', gstin: '27AABCM1234N1Z3', creditDays: 30 });
  const karnataka = await party({ name: 'Karnataka Components Pvt Ltd', partyType: 'supplier', stateCode: '29', gstin: '29AABCK1234L1Z5' });
  const pune = await party({ name: 'Pune Steel Traders', partyType: 'supplier', stateCode: '27', gstin: '27AABCP1234Q1Z7' });
  const apex = await party({ name: 'Apex Legal Associates', partyType: 'supplier', stateCode: '27', gstin: '27AABCA1234F1Z5', creditDays: 15 });
  const widget = await item({ name: 'Demo Widget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '100', openingStockRate: '50' });
  const gadget = await item({ name: 'Demo Gadget', itemType: 'goods', unit: 'NOS', hsnCode: '8501', openingStock: '60', openingStockRate: '120' });
  const transport = await item({ name: 'Goods Transport Charges', itemType: 'service', unit: 'NOS', taxRateId: r5 });
  const software = await item({ name: 'Software Subscription', itemType: 'service', unit: 'NOS', taxRateId: r18 });

  type L = { itemId: string; hsnCode?: string; quantity: string; rate: string; taxRateId: string; reverseCharge?: boolean; itcEligibility?: 'eligible' | 'ineligible' | 'reversal' };
  const before = async (): Promise<number> =>
    Number((await client.query<{ n: string }>('SELECT (SELECT count(*) FROM purchase_documents WHERE company_id = $1) + (SELECT count(*) FROM expenses WHERE company_id = $1) AS n', [companyId])).rows[0]!.n);
  const start = await before();

  const bill = async (key: string, date: string, supplierId: string, supplierBillNumber: string, lines: L[]): Promise<string> => {
    const made = await purchaseCore.createDraft(
      maker,
      BILL_SPEC,
      { date, supplierId, supplierBillNumber, supplierBillDate: date, notes: `GSTR-2B seed ${key}`, lines: lines.map((l) => ({ ...l, discount: null })) },
      { idempotency: { key: `${IKEY}:${key}`, hash: createHash('sha256').update(`${IKEY}:${key}`).digest('hex') } },
    );
    if (made.replayed) return made.id;
    const header = await purchaseCore.getDetail(maker, BILL_SPEC, made.id);
    const submitted = await review.submit(maker, { documentType: 'purchase_bill', documentId: made.id, documentVersion: header.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    return made.id;
  };

  const ms101 = await bill('MS101', `${SEP}-03`, mehta, 'MS/101', [{ itemId: widget, quantity: '10', rate: '100.00', taxRateId: r18 }]);
  await bill('MS102', `${SEP}-05`, mehta, 'MS/102', [{ itemId: widget, quantity: '5', rate: '200.00', taxRateId: r18 }]);
  await bill('KC55', `${SEP}-07`, karnataka, 'KC-55', [{ itemId: gadget, quantity: '5', rate: '200.00', taxRateId: r12 }]);
  await bill('MS103', `${SEP}-09`, mehta, 'MS/103', [
    { itemId: widget, quantity: '2', rate: '100.00', taxRateId: r18 },
    { itemId: transport, hsnCode: '996511', quantity: '1', rate: '1000.00', taxRateId: r5, reverseCharge: true },
  ]);
  await bill('KC56', `${SEP}-12`, karnataka, 'KC-56', [
    { itemId: gadget, quantity: '2', rate: '100.00', taxRateId: r12 },
    { itemId: software, hsnCode: '997331', quantity: '1', rate: '500.00', taxRateId: r18, itcEligibility: 'ineligible' },
  ]);
  await bill('PS7', '2026-07-14', pune, 'PS-0007', [{ itemId: widget, quantity: '4', rate: '250.00', taxRateId: r18 }]);

  // An expense with a GSTIN supplier that the 2B file will not carry.
  const category = (await client.query<{ id: string }>('SELECT id FROM expense_categories WHERE company_id = $1 AND name = $2', [companyId, 'Professional & Legal Fees'])).rows[0]?.id;
  if (category) {
    const made = await expenses.createDraft(
      maker,
      { date: `${SEP}-15`, paymentMode: 'payable', partyId: apex, vendorBillNumber: 'AL/301', vendorBillDate: `${SEP}-15`, notes: 'GSTR-2B seed expense', lines: [{ categoryId: category, description: 'Contract review', amount: '11800.00', taxRateId: r18 }] },
      { idempotency: { key: `${IKEY}:AL301`, hash: createHash('sha256').update(`${IKEY}:AL301`).digest('hex') } },
    );
    if (!made.replayed) {
      const detail = await expenses.getDetail(maker, made.id);
      const submitted = await review.submit(maker, { documentType: 'expense', documentId: made.id, documentVersion: detail.version });
      await review.open(reviewer, submitted.item.id);
      await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    }
  }

  // A posted purchase return of two widgets on MS/101 (the 2B file carries a matching credit note).
  const existing = await client.query('SELECT 1 FROM purchase_documents WHERE company_id = $1 AND doc_type = $2 AND reason = $3', [companyId, 'debit_note', ITC_NOTE_RETURN]);
  if (!existing.rows[0]) {
    const { id } = await debitNotes.createFromBill(maker, ms101, { kind: 'return' });
    const draft = await purchaseCore.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.updateDraft(
      maker,
      id,
      { date: `${SEP}-20`, kind: 'return', reason: ITC_NOTE_RETURN, lines: draft.lines.map((l) => ({ sourceLineId: l.source!.lineId, quantity: '2', ...(l.godown ? { godownId: l.godown.id } : {}) })) },
      draft.version,
    );
    const ready = await purchaseCore.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    const submitted = await review.submit(maker, { documentType: 'debit_note', documentId: id, documentVersion: ready.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
  }
  return (await before()) - start;
}
