import { allocateOldestFirst, type ReceiptPaymentBody } from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as cheques from '../../modules/banking/banking.cheques.service.js';
import * as banking from '../../modules/banking/banking.documents.service.js';
import '../../modules/banking/banking.review-adapter.js';
import { assertSalesReceiptRules } from '../../modules/banking/banking.sales-receipts.service.js';
import { getOpenItems } from '../../modules/banking/banking.settlement.service.js';
import type { BankingCtx } from '../../modules/banking/banking.types.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as review from '../../modules/review/review.service.js';

/**
 * T-1603 D: demo receipts and payments in Company A, written ENTIRELY through the banking service functions in a
 * widened (platform) session on the owner connection, like `seed-expenses.ts`. Entered by demo-data-entry-operator,
 * posted by demo-ca-manager through the managing firm (the review adapters arrive with T-1605).
 *
 *   B1  a POSTED receipt from Sharma Traders into HDFC Current A/c settling every open invoice, oldest first
 *   B3  a POSTED payment (bank transfer) to Mehta Steel Suppliers settling every open bill, oldest first
 *   ADV a DRAFT receipt from Bengaluru Retail Pvt Ltd with an unallocated amount (the advance flag; it posts with a
 *       warning, Q-ACC-06 A)
 *   CHQ a DRAFT cheque receipt from Bengaluru Retail Pvt Ltd (cheque dated on the document date)
 *   CHQ-BNC a received cheque (2,000.00) that bounced on the day with 250.00 bank charges (T-1606)
 *   CHQ-PDC a DRAFT post-dated cheque receipt (cheque dated 10 days ahead; cannot post before then, Q-BNK-05 A)
 *   SALES-RCPT a DRAFT receipt with origin 'sales' by demo-sales-user against a customer's open invoice (T-1603 D11)
 *   RENT a POSTED cash payment to the ledger Rent (no party, no allocations)
 *   B5  (T-1604) a POSTED contra: 20,000.00 cash deposited into HDFC Current A/c (Dr HDFC, Cr Cash)
 *
 * T-1605 D9 (review items, through the review engine; the Sales User receipt is submitted by the Sales User, D6):
 *   Company A  ADV submitted by demo-data-entry-operator (shows the advance flag); a payment against the payable
 *              expense A2 submitted; CHQ submitted and RETURNED by demo-ca-manager ("Allocate to the older invoice
 *              first"); one contra (cash deposit) submitted.
 *   Company D  (internal) one cash receipt (courier refund) submitted by demo-d-accountant, awaiting demo-d-owner.
 *
 * T-1607 D (reconciliation demo, Company A): a second bank account "HDFC Current (M8 demo)" with its own ledger, documents shaped
 * like B1, B2, B3, B4 (bounce of B2 with 250.00 to Bank Charges, through the T-1606 bounce service) and B5, and a parsed statement
 * upload mirroring B6, left UNRECONCILED so the one-click auto-match can be tried live.
 *
 * Idempotent: every document is created under a fixed idempotency key (`seed-banking:<key>`), so a second run
 * replays the earlier document and does nothing further.
 */

const KEY = 'seed-banking';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedBankingDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed banking: "${name}" was not found; run the demo, sales, purchase and expenses seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const operator = await actor('data-entry-operator', 'data-entry-operator', { scopeType: 'company', scopeId: companyA });
  const manager = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });
  const companyD = await idOf('Demo Company D', 'companies');
  const accountantD = await actor('d-accountant', 'accountant-manager', { scopeType: 'company', scopeId: companyD });

  const client = await pool.connect();
  let documents = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      documents = await seedCompanyA(client, companyA, operator, manager);
      documents += await seedSalesReceiptA(client, companyA, await actor('sales-user', 'sales-user', { scopeType: 'company', scopeId: companyA }));
      documents += await seedReviewA(client, companyA, operator, manager);
      documents += await seedReviewD(client, companyD, accountantD);
      documents += await seedReconciliationA(client, companyA, operator, manager);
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

function ctxOf(client: PoolClient, companyId: string, actor: Actor): BankingCtx {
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

async function ledgerId(client: PoolClient, companyId: string, name: string): Promise<string> {
  const ledger = await masters.findLedgerByName(client, companyId, name);
  if (!ledger) throw new Error(`Seed banking: no ledger "${name}" for company ${companyId}.`);
  return ledger.id;
}

async function partyId(client: PoolClient, companyId: string, name: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyId, name]);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed banking: no party "${name}" for company ${companyId}.`);
  return id;
}

async function exists(client: PoolClient, companyId: string, key: string): Promise<boolean> {
  const { rows } = await client.query('SELECT 1 FROM banking_documents WHERE company_id = $1 AND idempotency_key = $2', [companyId, `${KEY}:${key}`]);
  return rows.length > 0;
}

async function seedCompanyA(client: PoolClient, companyId: string, operator: Actor, manager: Actor): Promise<number> {
  const date = await today(client);
  const makerCtx = ctxOf(client, companyId, operator);
  const posterCtx = ctxOf(client, companyId, manager);
  const hdfc = await ledgerId(client, companyId, 'HDFC Current A/c');
  const cash = await ledgerId(client, companyId, 'Cash');
  const rent = await ledgerId(client, companyId, 'Rent');
  const sharma = await partyId(client, companyId, 'Sharma Traders');
  const mehta = await partyId(client, companyId, 'Mehta Steel Suppliers');
  const bengaluru = await partyId(client, companyId, 'Bengaluru Retail Pvt Ltd');

  const create = async (key: string, docType: 'receipt' | 'payment', body: ReceiptPaymentBody, postIt: boolean): Promise<number> => {
    const hash = createHash('sha256').update(`${KEY}:${key}`).digest('hex');
    const created = await banking.createDraft(makerCtx, docType, body, { idempotency: { key: `${KEY}:${key}`, hash } });
    if (created.replayed) return 0;
    if (postIt) await banking.post(posterCtx, docType, created.id, { expectedVersion: 1 });
    return 1;
  };

  let created = 0;

  // B1: every open invoice of Sharma Traders, oldest first, one receipt (amount set to the balances).
  if (!(await exists(client, companyId, 'B1'))) {
    const open = await getOpenItems(makerCtx, { partyId: sharma, direction: 'receipt' });
    const items = open.items.filter((i) => i.targetType === 'sales_invoice');
    const total = items.reduce((s, i) => s.plus(i.balance), new Decimal(0));
    if (total.gt(0)) {
      const fill = allocateOldestFirst(total.toFixed(2), items);
      created += await create(
        'B1',
        'receipt',
        {
          date,
          cashBankLedgerId: hdfc,
          counterparty: { kind: 'party', partyId: sharma },
          amount: total.toFixed(2),
          instrument: 'bank_transfer',
          instrumentReference: 'NEFT-SEED-B1',
          narration: 'Receipt against open invoices',
          allocations: fill.allocations,
        },
        true,
      );
    }
  }

  // B3: every open bill of Mehta Steel Suppliers, oldest first, one payment.
  if (!(await exists(client, companyId, 'B3'))) {
    const open = await getOpenItems(makerCtx, { partyId: mehta, direction: 'payment' });
    const items = open.items.filter((i) => i.targetType === 'purchase_bill');
    const total = items.reduce((s, i) => s.plus(i.balance), new Decimal(0));
    if (total.gt(0)) {
      const fill = allocateOldestFirst(total.toFixed(2), items);
      created += await create(
        'B3',
        'payment',
        {
          date,
          cashBankLedgerId: hdfc,
          counterparty: { kind: 'party', partyId: mehta },
          amount: total.toFixed(2),
          instrument: 'bank_transfer',
          instrumentReference: 'NEFT-SEED-B3',
          narration: 'Payment against open bills',
          allocations: fill.allocations,
        },
        true,
      );
    }
  }

  // An advance: money received with nothing allocated (a draft; it posts with the BANKING_ADVANCE_NO_GST warning, Q-ACC-06 A).
  created += await create(
    'ADV',
    'receipt',
    { date, cashBankLedgerId: hdfc, counterparty: { kind: 'party', partyId: bengaluru }, amount: '1100.00', instrument: 'upi', instrumentReference: 'UPI-SEED-ADV', narration: 'Advance towards the next order' },
    false,
  );

  // A cheque received, still a draft (cheque dated on the document date).
  created += await create(
    'CHQ',
    'receipt',
    {
      date,
      cashBankLedgerId: hdfc,
      counterparty: { kind: 'party', partyId: bengaluru },
      amount: '500.00',
      instrument: 'cheque',
      cheque: { number: '482913', date, bank: 'State Bank of India' },
      narration: 'Cheque received, to be deposited',
    },
    false,
  );

  // A post-dated cheque received (Q-BNK-05 A): a draft that cannot post before the cheque date (10 days ahead).
  const chequeDate = (await client.query<{ d: string }>('SELECT (($1::date) + 10)::text AS d', [date])).rows[0]!.d;
  created += await create(
    'CHQ-PDC',
    'receipt',
    {
      date,
      cashBankLedgerId: hdfc,
      counterparty: { kind: 'party', partyId: bengaluru },
      amount: '2500.00',
      instrument: 'cheque',
      cheque: { number: '482914', date: chequeDate, bank: 'State Bank of India' },
      narration: 'Post-dated cheque, to be deposited on the cheque date',
    },
    false,
  );

  // A cash payment to a ledger: rent, no party, no allocations.
  created += await create(
    'RENT',
    'payment',
    { date, cashBankLedgerId: cash, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '3000.00', instrument: 'cash', narration: 'Office rent, cash part' },
    true,
  );

  // T-1606: an issued cheque still pending, and a received cheque (a rent refund) deposited and marked presented.
  // A received cheque that bounced, with the bank's charges (B4 shape), is seeded below.
  created += await create(
    'CHQ-ISS',
    'payment',
    { date, cashBankLedgerId: hdfc, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '1500.00', instrument: 'cheque', cheque: { number: '000111', date }, narration: 'Rent by cheque' },
    true,
  );
  const refundCreated = await create(
    'CHQ-REC',
    'receipt',
    { date, cashBankLedgerId: hdfc, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '750.00', instrument: 'cheque', cheque: { number: '123456', date, bank: 'State Bank of India' }, narration: 'Rent refund by cheque' },
    true,
  );
  if (refundCreated > 0) {
    created += refundCreated;
    const { rows } = await client.query<{ id: string; version: string }>(
      `SELECT id::text AS id, version::text AS version FROM banking_documents WHERE company_id = $1 AND cheque_number = '123456' AND doc_type = 'receipt' AND status = 'posted' ORDER BY created_at DESC LIMIT 1`,
      [companyId],
    );
    if (rows[0]) await cheques.markPresented(posterCtx, rows[0].id, { expectedVersion: Number(rows[0].version), presentedOn: date });
  }

  // T-1606 B4 shape: a received cheque that bounced, with the bank's charges. The reversing payment voucher is posted by the bounce itself.
  const bounceCreated = await create(
    'CHQ-BNC',
    'receipt',
    { date, cashBankLedgerId: hdfc, counterparty: { kind: 'ledger', ledgerId: rent }, amount: '2000.00', instrument: 'cheque', cheque: { number: '123457', date, bank: 'Axis Bank' }, narration: 'Rent deposit by cheque' },
    true,
  );
  if (bounceCreated > 0) {
    created += bounceCreated;
    const { rows } = await client.query<{ id: string; version: string }>(
      `SELECT id::text AS id, version::text AS version FROM banking_documents WHERE company_id = $1 AND cheque_number = '123457' AND doc_type = 'receipt' AND status = 'posted' ORDER BY created_at DESC LIMIT 1`,
      [companyId],
    );
    if (rows[0]) {
      await cheques.bounce(posterCtx, rows[0].id, {
        expectedVersion: Number(rows[0].version),
        bouncedOn: date,
        reason: 'Funds insufficient',
        charges: { amount: '250.00', ledgerId: await ledgerId(client, companyId, 'Bank Charges') },
        confirmed: true,
      });
    }
  }

  // B5 (T-1604): cash deposited into the bank, a contra (from Cash, to HDFC).
  if (!(await exists(client, companyId, 'B5'))) {
    const hash = createHash('sha256').update(`${KEY}:B5`).digest('hex');
    const contra = await banking.createContraDraft(
      makerCtx,
      { date, fromLedgerId: cash, toLedgerId: hdfc, amount: '20000.00', instrument: 'cash', narration: 'Cash deposited into HDFC' },
      { idempotency: { key: `${KEY}:B5`, hash } },
    );
    if (!contra.replayed) {
      await banking.post(posterCtx, 'contra', contra.id, { expectedVersion: 1 });
      created += 1;
    }
  }
  return created;
}

const RETURN_NOTE = 'Allocate to the older invoice first.';

/** Submits a draft once (a document that already has a review item is left alone). Returns the item. */
async function submitOnce(ctx: BankingCtx, docType: 'receipt' | 'payment' | 'contra', id: string): Promise<{ id: string; version: number } | null> {
  if (await review.getReviewHead(ctx.client, ctx.companyId, docType, id)) return null;
  const detail = await banking.getDetail(ctx, id, docType);
  const { item } = await review.submit(ctx, { documentType: docType, documentId: id, documentVersion: detail.version });
  return { id: item.id, version: item.version };
}

async function draftId(client: PoolClient, companyId: string, key: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM banking_documents WHERE company_id = $1 AND idempotency_key = $2', [companyId, `${KEY}:${key}`]);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed banking: draft "${key}" is missing for company ${companyId}.`);
  return id;
}

/**
 * T-1603 D11 + T-1605 D9: a Sales User's receipt against a customer's open invoice, a draft with origin `sales`,
 * submitted by the Sales User themselves through the review engine (the D6 own-document fallback: the Sales User holds
 * no `banking.*` key). The sales rules run first, as on the route. Idempotent by key; a draft left unsubmitted by an
 * earlier run is submitted now.
 */
async function seedSalesReceiptA(client: PoolClient, companyId: string, sales: Actor): Promise<number> {
  const ctx = ctxOf(client, companyId, sales);
  if (await exists(client, companyId, 'SALES-RCPT')) return (await submitOnce(ctx, 'receipt', await draftId(client, companyId, 'SALES-RCPT'))) ? 1 : 0;
  const hdfc = await ledgerId(client, companyId, 'HDFC Current A/c');
  const customers = await client.query<{ id: string }>("SELECT id FROM parties WHERE company_id = $1 AND party_type IN ('customer', 'both') AND status = 'active' ORDER BY name", [companyId]);
  for (const { id } of customers.rows) {
    const open = await getOpenItems(ctx, { partyId: id, direction: 'receipt' });
    const invoice = open.items.find((i) => i.targetType === 'sales_invoice' && new Decimal(i.balance).gt(0));
    if (!invoice) continue;
    const amount = Decimal.min(new Decimal(invoice.balance), new Decimal('500.00')).toFixed(2);
    const body: ReceiptPaymentBody = {
      date: await today(client),
      cashBankLedgerId: hdfc,
      counterparty: { kind: 'party', partyId: id },
      amount,
      instrument: 'upi',
      instrumentReference: 'UPI-SEED-SALES',
      narration: 'Collected by sales against the invoice',
      allocations: [{ targetType: 'sales_invoice', targetId: invoice.targetId, amount }],
    };
    await assertSalesReceiptRules(ctx, body);
    const hash = createHash('sha256').update(`${KEY}:SALES-RCPT`).digest('hex');
    const created = await banking.createDraft(ctx, 'receipt', body, { origin: 'sales', idempotency: { key: `${KEY}:SALES-RCPT`, hash } });
    await submitOnce(ctx, 'receipt', created.id);
    return created.replayed ? 0 : 1;
  }
  return 0;
}

async function seedReviewA(client: PoolClient, companyId: string, operator: Actor, manager: Actor): Promise<number> {
  const date = await today(client);
  const makerCtx = ctxOf(client, companyId, operator);
  const reviewerCtx = ctxOf(client, companyId, manager);
  const hdfc = await ledgerId(client, companyId, 'HDFC Current A/c');
  const cash = await ledgerId(client, companyId, 'Cash');
  let count = 0;

  // An advance receipt, submitted: the item carries BANKING_ADVANCE_NO_GST and bulk approve skips it.
  if (await submitOnce(makerCtx, 'receipt', await draftId(client, companyId, 'ADV'))) count += 1;

  // The cheque receipt, submitted and returned with a comment.
  const chq = await submitOnce(makerCtx, 'receipt', await draftId(client, companyId, 'CHQ'));
  if (chq) {
    await review.open(reviewerCtx, chq.id);
    await review.reject(reviewerCtx, chq.id, { expectedVersion: chq.version, comment: RETURN_NOTE });
    count += 1;
  }

  // A payment against the payable expense A2 (the supplier's open expense balance), submitted.
  if (!(await exists(client, companyId, 'R-PAY'))) {
    const apex = await partyId(client, companyId, 'Apex Legal Associates');
    const open = await getOpenItems(makerCtx, { partyId: apex, direction: 'payment' });
    const items = open.items.filter((i) => i.targetType === 'expense');
    const total = items.reduce((sum, i) => sum.plus(i.balance), new Decimal(0));
    if (total.gt(0)) {
      const fill = allocateOldestFirst(total.toFixed(2), items);
      const created = await banking.createDraft(
        makerCtx,
        'payment',
        {
          date,
          cashBankLedgerId: hdfc,
          counterparty: { kind: 'party', partyId: apex },
          amount: total.toFixed(2),
          instrument: 'bank_transfer',
          instrumentReference: 'NEFT-SEED-RPAY',
          narration: 'Payment against the legal fees expense',
          allocations: fill.allocations,
        },
        { idempotency: { key: `${KEY}:R-PAY`, hash: createHash('sha256').update(`${KEY}:R-PAY`).digest('hex') } },
      );
      if (!created.replayed && (await submitOnce(makerCtx, 'payment', created.id))) count += 1;
    }
  }

  // A contra (cash deposit), submitted.
  if (!(await exists(client, companyId, 'R-CONTRA'))) {
    const contra = await banking.createContraDraft(
      makerCtx,
      { date, fromLedgerId: cash, toLedgerId: hdfc, amount: '5000.00', instrument: 'cash', narration: 'Cash deposit awaiting review' },
      { idempotency: { key: `${KEY}:R-CONTRA`, hash: createHash('sha256').update(`${KEY}:R-CONTRA`).digest('hex') } },
    );
    if (!contra.replayed && (await submitOnce(makerCtx, 'contra', contra.id))) count += 1;
  }
  return count;
}

/** T-1605 D9, Company D (internal): one cash receipt (a courier refund, ledger counterparty) submitted by the accountant, awaiting the owner. */
async function seedReviewD(client: PoolClient, companyId: string, accountant: Actor): Promise<number> {
  if (await exists(client, companyId, 'R-D2')) return 0;
  const date = await today(client);
  const ctx = ctxOf(client, companyId, accountant);
  const cash = await ledgerId(client, companyId, 'Cash');
  const courier = await ledgerId(client, companyId, 'Postage & Courier');
  const created = await banking.createDraft(
    ctx,
    'receipt',
    { date, cashBankLedgerId: cash, counterparty: { kind: 'ledger', ledgerId: courier }, amount: '450.00', instrument: 'cash', narration: 'Courier refund received in cash' },
    { idempotency: { key: `${KEY}:R-D2`, hash: createHash('sha256').update(`${KEY}:R-D2`).digest('hex') } },
  );
  if (created.replayed) return 0;
  return (await submitOnce(ctx, 'receipt', created.id)) ? 1 : 0;
}

// ---------------------------------------------------------------- T-1607 reconciliation demo

const RECON_ACCOUNT = 'HDFC Current (M8 demo)';

/**
 * Dates are relative to the seed date: the ticket's 15 Apr is `base` (today minus 13 days), so 28 Apr is today. Book side on the
 * M8 demo ledger: B1 receipt 12,000.00 (UTR123, base), B5 contra 20,000.00 (base+3), B2 cheque receipt 5,000.00 (cheque 123456,
 * base+5), B3 cheque payment 1,000.00 (cheque 000111, base+7), B4 bounce of B2 (base+10, 250.00 to Bank Charges, posted by the
 * T-1606 bounce service). Statement (B6), in date order: base NEFT Cr 12,000.00, +3 CASH DEP Cr 20,000.00, +6 CLG 123456 Cr
 * 5,000.00, +9 RTN CHQ 123456 Dr 5,000.00, +9 CHQ RTN CHGS Dr 250.00, +13 INT CREDIT Cr 150.00; closing 31,900.00. Book balance
 * 30,750.00; BRS difference 0.00. Counterparties are ledgers (Rent), so the open invoices of the earlier banking seed stay free.
 */
async function seedReconciliationA(client: PoolClient, companyId: string, operator: Actor, manager: Actor): Promise<number> {
  const { rows: existing } = await client.query('SELECT 1 FROM bank_accounts WHERE company_id = $1 AND name = $2', [companyId, RECON_ACCOUNT]);
  if (existing.length > 0) return 0;
  const date = await today(client);
  const makerCtx = ctxOf(client, companyId, operator);
  const posterCtx = ctxOf(client, companyId, manager);
  const bank = await masters.createBankAccount(
    client,
    companyId,
    { name: RECON_ACCOUNT, bankName: 'HDFC Bank', accountNumber: '50100000098765', ifsc: 'HDFC0001234', branch: 'Demo Branch' },
    { userId: operator.userId },
  );
  const bankLedger = bank.ledgerId!;
  const cash = await ledgerId(client, companyId, 'Cash');
  const rent = await ledgerId(client, companyId, 'Rent');

  const addDays = async (days: number): Promise<string> => {
    const { rows } = await client.query<{ d: string }>('SELECT ($1::date + $2::int)::text AS d', [date, days]);
    return rows[0]!.d;
  };
  const base = await addDays(-13);
  const dayOf = async (offset: number): Promise<string> => addDays(offset - 13);

  const make = async (key: string, docType: 'receipt' | 'payment', body: ReceiptPaymentBody): Promise<string> => {
    const hash = createHash('sha256').update(`${KEY}:${key}`).digest('hex');
    const created = await banking.createDraft(makerCtx, docType, body, { idempotency: { key: `${KEY}:${key}`, hash } });
    await banking.post(posterCtx, docType, created.id, { expectedVersion: 1 });
    return created.id;
  };
  const ledgerCp = { kind: 'ledger' as const, ledgerId: rent };
  const b2Date = await dayOf(5);
  const b3Date = await dayOf(7);
  const bounceDate = await dayOf(10);
  await make('M8-B1', 'receipt', { date: base, cashBankLedgerId: bankLedger, counterparty: ledgerCp, amount: '12000.00', instrument: 'bank_transfer', instrumentReference: 'UTR123', narration: 'Receipt by NEFT (M8 demo, B1)' });
  const b2Id = await make('M8-B2', 'receipt', { date: b2Date, cashBankLedgerId: bankLedger, counterparty: ledgerCp, amount: '5000.00', instrument: 'cheque', cheque: { number: '123456', date: b2Date, bank: 'State Bank of India' }, narration: 'Cheque received (M8 demo, B2)' });
  await make('M8-B3', 'payment', { date: b3Date, cashBankLedgerId: bankLedger, counterparty: ledgerCp, amount: '1000.00', instrument: 'cheque', cheque: { number: '000111', date: b3Date }, narration: 'Cheque issued, not yet presented (M8 demo, B3)' });
  const contraHash = createHash('sha256').update(`${KEY}:M8-B5`).digest('hex');
  const contra = await banking.createContraDraft(
    makerCtx,
    { date: await dayOf(3), fromLedgerId: cash, toLedgerId: bankLedger, amount: '20000.00', instrument: 'cash', narration: 'Cash deposited (M8 demo, B5)' },
    { idempotency: { key: `${KEY}:M8-B5`, hash: contraHash } },
  );
  await banking.post(posterCtx, 'contra', contra.id, { expectedVersion: 1 });
  // B4: cheque 123456 (B2) bounces, bank charges 250.00 to Bank Charges, through the T-1606 bounce service.
  const { rows: b2Rows } = await client.query<{ version: string }>('SELECT version::text AS version FROM banking_documents WHERE company_id = $1 AND id = $2', [companyId, b2Id]);
  await cheques.bounce(posterCtx, b2Id, {
    expectedVersion: Number(b2Rows[0]!.version),
    bouncedOn: bounceDate,
    reason: 'Funds insufficient',
    charges: { amount: '250.00', ledgerId: await ledgerId(client, companyId, 'Bank Charges') },
    confirmed: true,
  });

  // The statement upload (inserted directly, as the other statement demo seeds do; no parser call).
  const fileName = 'demo-m8-reconciliation.csv';
  const { rows: up } = await client.query<{ id: string }>(
    `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by, parsed_at, row_count)
     VALUES ($1, $2, $3, $4, 1024, $5, 'csv', 'parsed', $6, now(), 6) RETURNING id`,
    [companyId, bank.id, `demo/${fileName}`, fileName, createHash('sha256').update(`${companyId}:${fileName}`).digest('hex'), operator.userId],
  );
  const lines: Array<{ offset: number; narration: string; reference: string | null; debit: string | null; credit: string | null; balance: string; channel: string }> = [
    { offset: 0, narration: 'NEFT CR SHARMA TRADERS UTR123', reference: 'UTR123', debit: null, credit: '12000.00', balance: '12000.00', channel: 'neft' },
    { offset: 3, narration: 'CASH DEP', reference: null, debit: null, credit: '20000.00', balance: '32000.00', channel: 'cash' },
    { offset: 6, narration: 'CLG 123456', reference: '123456', debit: null, credit: '5000.00', balance: '37000.00', channel: 'cheque' },
    { offset: 9, narration: 'RTN CHQ 123456', reference: '123456', debit: '5000.00', credit: null, balance: '32000.00', channel: 'cheque' },
    { offset: 9, narration: 'CHQ RTN CHGS', reference: null, debit: '250.00', credit: null, balance: '31750.00', channel: 'other' },
    { offset: 13, narration: 'INT CREDIT', reference: null, debit: null, credit: '150.00', balance: '31900.00', channel: 'other' },
  ];
  let seq = 0;
  for (const l of lines) {
    seq += 1;
    await client.query(
      `INSERT INTO statement_txns (company_id, upload_id, bank_account_id, seq, page, txn_date, narration, reference, debit, credit, running_balance, confidence, balance_mismatch, channel, side)
       VALUES ($1, $2, $3, $4, 1, $5::date, $6, $7, $8::numeric, $9::numeric, $10::numeric, '0.9800', false, $11::statement_txn_channel, $12::statement_side)`,
      [companyId, up[0]!.id, bank.id, seq, await dayOf(l.offset), l.narration, l.reference, l.debit, l.credit, l.balance, l.channel, l.debit ? 'purchase' : 'sales'],
    );
  }
  return 6;
}
