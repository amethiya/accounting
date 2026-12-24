import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { ensureAssignment, ensureDemoUser, ensureMembership, roleIdOf, userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as accounting from '../../modules/accounting/accounting.service.js';
import * as cheques from '../../modules/banking/banking.cheques.service.js';
import * as banking from '../../modules/banking/banking.documents.service.js';
import '../../modules/banking/banking.review-adapter.js';
import { assertSalesReceiptRules } from '../../modules/banking/banking.sales-receipts.service.js';
import { getOpenItems } from '../../modules/banking/banking.settlement.service.js';
import type { BankingCtx } from '../../modules/banking/banking.types.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as bills from '../../modules/purchase/purchase.bills.service.js';
import * as debitNotes from '../../modules/purchase/purchase.debit-notes.service.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
import * as purchaseCore from '../../modules/purchase/purchase.documents.service.js';
import * as orders from '../../modules/purchase/purchase.orders.service.js';
import '../../modules/purchase/purchase.orders.review.js';
import '../../modules/purchase/purchase.review-adapter.js';
import * as review from '../../modules/review/review.service.js';
import * as salesCore from '../../modules/sales/sales.documents.service.js';
import * as invoices from '../../modules/sales/sales.invoices.service.js';
import '../../modules/sales/sales.review-adapter.js';
import * as settings from '../../modules/settings/settings.service.js';
import * as statementPosting from '../../modules/statement/statement.posting.service.js';

/**
 * T-4208 demo data for the follow-up features, written through the modules' public services in a widened (platform)
 * session on the owner connection, like the other demo seeds. Runs last. Every block checks its marker (a `SEED-T4208-`
 * reference or narration, or a fixed idempotency key) and skips when present, so a re-run creates nothing.
 *
 *   D1  Company D (self-managed): bank account "HDFC Current A/c" and receipt/payment/contra posting directly (override `none`).
 *   D2  Ledgers Interest Received, Discount Allowed, Discount Received in Companies A and D.
 *   D3  A second Sales User (demo-sales-user-2) in Company A with one draft receipt of their own.
 *   D4  Company A: a cheque receipt allocated to Bengaluru's invoice, presented, then bounced (the invoice reopens).
 *   D5  On-account money, left unsettled. A: a statement row posted as a receipt from Sharma Traders equal to an open
 *       invoice, and a Rs 50 journal Dr Discount Allowed / Cr Sharma Traders. D: a payment voucher to Pune Office
 *       Supplies equal to an open bill.
 *   D6  Company D: an invoice of 10,000.00 with 9,950.00 received against it (balance 50.00 open).
 *   D7  Company D: a debit note posted then voided. Company A: a second open purchase order with another place of supply.
 */

const KEY = 'seed-followups';
const MARK = 'SEED-T4208';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const idem = (key: string): { key: string; hash: string } => ({ key: `${KEY}:${key}`, hash: sha(`${KEY}:${key}`) });

export async function seedFollowupsDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed follow-ups: "${name}" was not found; run the earlier seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const companyD = await idOf('Demo Company D', 'companies');

  // D3: the second Sales User, same password convention as every demo user.
  const sales2 = await ensureDemoUser(db, 'sales-user-2', 'Sales User 2');
  await ensureAssignment(db, { userId: sales2, roleId: await roleIdOf(db, 'sales-user'), scopeType: 'company', scopeId: companyA });
  await ensureMembership(db, sales2, companyA);

  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const inA = { scopeType: 'company' as const, scopeId: companyA };
  const inD = { scopeType: 'company' as const, scopeId: companyD };
  const A = {
    operator: await actor('data-entry-operator', 'data-entry-operator', inA),
    owner: await actor('business-owner', 'business-owner', inA),
    manager: await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId }),
    sales: await actor('sales-user', 'sales-user', inA),
    sales2: await actor('sales-user-2', 'sales-user', inA),
    accountant: await actor('accountant-manager', 'accountant-manager', inA),
  };
  const D = { owner: await actor('d-owner', 'business-owner', inD) };

  let documents = 0;
  documents += await inTransaction(pool, (client) => seedCompanyA(client, companyA, A));
  documents += await inTransaction(pool, (client) => seedCompanyD(client, companyD, D.owner));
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

function ctxOf(client: PoolClient, companyId: string, actor: Actor): BankingCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

async function scalar(client: PoolClient, sql: string, params: unknown[]): Promise<string | null> {
  const { rows } = await client.query<{ v: string | null }>(sql, params);
  return rows[0]?.v ?? null;
}

async function today(client: PoolClient): Promise<string> {
  return (await scalar(client, "SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS v", []))!;
}

async function ledgerId(client: PoolClient, companyId: string, name: string): Promise<string> {
  const ledger = await masters.findLedgerByName(client, companyId, name);
  if (!ledger) throw new Error(`Seed follow-ups: no ledger "${name}" for company ${companyId}.`);
  return ledger.id;
}

async function partyId(client: PoolClient, companyId: string, name: string): Promise<string> {
  const id = await scalar(client, 'SELECT id::text AS v FROM parties WHERE company_id = $1 AND name = $2', [companyId, name]);
  if (!id) throw new Error(`Seed follow-ups: no party "${name}" for company ${companyId}.`);
  return id;
}

async function ensureParty(client: PoolClient, companyId: string, actor: Actor, body: Parameters<typeof masters.createParty>[2]): Promise<string> {
  const found = await scalar(client, 'SELECT id::text AS v FROM parties WHERE company_id = $1 AND name = $2', [companyId, body.name]);
  return found ?? (await masters.createParty(client, companyId, body, { userId: actor.userId })).id;
}

async function taxRateId(client: PoolClient, companyId: string, rate: string): Promise<string> {
  const id = await scalar(client, "SELECT id::text AS v FROM tax_rates WHERE company_id = $1 AND rate = $2::numeric AND status = 'active' ORDER BY created_at LIMIT 1", [companyId, rate]);
  if (!id) throw new Error(`Seed follow-ups: no active ${rate}% tax rate for company ${companyId}.`);
  return id;
}

/** D2: the three ledgers, created only where missing. */
async function ensureLedgers(client: PoolClient, companyId: string, actor: Actor): Promise<void> {
  const groups = await masters.listSystemGroupIds(client, companyId);
  const wanted: Array<{ name: string; group: string }> = [
    { name: 'Interest Received', group: 'indirect_income' },
    { name: 'Discount Allowed', group: 'indirect_expenses' },
    { name: 'Discount Received', group: 'indirect_income' },
  ];
  for (const { name, group } of wanted) {
    if (await masters.findLedgerByName(client, companyId, name)) continue;
    const groupId = groups[group];
    if (!groupId) throw new Error(`Seed follow-ups: system group "${group}" is missing for company ${companyId}.`);
    await masters.createLedger(client, companyId, { name, groupId }, { userId: actor.userId });
  }
}

/** A document of this seed by its narration marker (the idempotency key replays, the marker survives a key change). */
async function bankingDocExists(client: PoolClient, companyId: string, key: string): Promise<boolean> {
  return (await scalar(client, 'SELECT id::text AS v FROM banking_documents WHERE company_id = $1 AND idempotency_key = $2', [companyId, `${KEY}:${key}`])) !== null;
}

// ------------------------------------------------------------------- Company A

async function seedCompanyA(
  client: PoolClient,
  companyId: string,
  A: { operator: Actor; owner: Actor; manager: Actor; sales: Actor; sales2: Actor; accountant: Actor },
): Promise<number> {
  const date = await today(client);
  let created = 0;

  // D2
  await ensureLedgers(client, companyId, A.owner);

  const hdfc = await ledgerId(client, companyId, 'HDFC Current A/c');
  const bengaluru = await partyId(client, companyId, 'Bengaluru Retail Pvt Ltd');
  const sharma = await partyId(client, companyId, 'Sharma Traders');
  const posterCtx = ctxOf(client, companyId, A.manager);

  // D3: Sales User 2's own draft receipt (origin sales), against an open invoice of Bengaluru Retail. A draft left by an earlier run is kept.
  if (!(await bankingDocExists(client, companyId, 'SALES2-RCPT'))) {
    const ctx = ctxOf(client, companyId, A.sales2);
    const open = await getOpenItems(ctx, { partyId: bengaluru, direction: 'receipt' });
    const invoice = open.items.find((i) => i.targetType === 'sales_invoice' && new Decimal(i.balance).gt(0));
    if (invoice) {
      const amount = Decimal.min(new Decimal(invoice.balance), new Decimal('300.00')).toFixed(2);
      const body = {
        date,
        cashBankLedgerId: hdfc,
        counterparty: { kind: 'party' as const, partyId: bengaluru },
        amount,
        instrument: 'upi' as const,
        instrumentReference: `${MARK}-SALES2`,
        narration: `${MARK}-SALES2 collected by the second sales user`,
        allocations: [{ targetType: 'sales_invoice' as const, targetId: invoice.targetId, amount }],
      };
      await assertSalesReceiptRules(ctx, body);
      const draft = await banking.createDraft(ctx, 'receipt', body, { origin: 'sales', idempotency: idem('SALES2-RCPT') });
      if (!draft.replayed) created += 1;
    }
  }

  // D4: a cheque receipt allocated to Bengaluru's invoice, presented, then bounced. The invoice reopens; the bounced receipt stays in its payments panel as a 'bounced' row (not counted in the balance).
  if (!(await bankingDocExists(client, companyId, 'CHQ-INV-BNC'))) {
    const makerCtx = ctxOf(client, companyId, A.operator);
    const open = await getOpenItems(makerCtx, { partyId: bengaluru, direction: 'receipt' });
    const invoice = open.items.find((i) => i.targetType === 'sales_invoice' && new Decimal(i.balance).gt(0));
    if (invoice) {
      const amount = Decimal.min(new Decimal(invoice.balance), new Decimal('400.00')).toFixed(2);
      const draft = await banking.createDraft(
        makerCtx,
        'receipt',
        {
          date,
          cashBankLedgerId: hdfc,
          counterparty: { kind: 'party', partyId: bengaluru },
          amount,
          instrument: 'cheque',
          cheque: { number: '482999', date, bank: 'State Bank of India' },
          narration: `${MARK}-CHQ-INV cheque against the invoice, later bounced`,
          allocations: [{ targetType: 'sales_invoice', targetId: invoice.targetId, amount }],
        },
        { idempotency: idem('CHQ-INV-BNC') },
      );
      if (!draft.replayed) {
        await banking.post(posterCtx, 'receipt', draft.id, { expectedVersion: 1 });
        const version = async (): Promise<number> => Number(await scalar(client, 'SELECT version::text AS v FROM banking_documents WHERE company_id = $1 AND id = $2', [companyId, draft.id]));
        await cheques.markPresented(posterCtx, draft.id, { expectedVersion: await version(), presentedOn: date });
        await cheques.bounce(posterCtx, draft.id, {
          expectedVersion: await version(),
          bouncedOn: date,
          reason: 'Funds insufficient',
          confirmed: true,
        });
        created += 1;
      }
    }
  }

  // D5 (A): an open invoice for Sharma Traders, then the same amount received through a statement row and left unsettled.
  const maintenance = await scalar(client, "SELECT id::text AS v FROM items WHERE company_id = $1 AND name = 'Annual Maintenance'", [companyId]);
  if (!maintenance) throw new Error('Seed follow-ups: item "Annual Maintenance" is missing; run the sales seed first.');
  const invoiceCreated = await salesCore.createDraft(
    ctxOf(client, companyId, A.sales),
    invoices.INVOICE_SPEC,
    {
      date,
      customerId: sharma,
      notes: `${MARK}-INV maintenance, paid by bank transfer (matched on account later)`,
      lines: [{ itemId: maintenance, hsnCode: '998719', quantity: '1', rate: '1000.00', taxRateId: await taxRateId(client, companyId, '18'), discount: null }],
    },
    { idempotency: idem('INV-ONACCOUNT') },
  );
  if (!invoiceCreated.replayed) {
    const makerCtx = ctxOf(client, companyId, A.sales);
    const header = await salesCore.getDetail(makerCtx, invoices.INVOICE_SPEC, invoiceCreated.id);
    const submitted = await review.submit(makerCtx, { documentType: 'sales_invoice', documentId: invoiceCreated.id, documentVersion: header.version });
    const reviewerCtx = ctxOf(client, companyId, A.manager);
    await review.open(reviewerCtx, submitted.item.id);
    await review.approve(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    created += 1;
  }

  // The statement row: assigned to Sharma Traders, 1,180.00 credit (the invoice total), posted as a receipt through the statement engine.
  const STATEMENT_FILE = 'demo-followups-onaccount.csv';
  if ((await scalar(client, 'SELECT id::text AS v FROM statement_uploads WHERE company_id = $1 AND original_filename = $2', [companyId, STATEMENT_FILE])) === null) {
    const bankId = await scalar(client, "SELECT id::text AS v FROM bank_accounts WHERE company_id = $1 AND name = 'Demo Current Account'", [companyId]);
    if (!bankId) throw new Error('Seed follow-ups: bank account "Demo Current Account" is missing; run the demo seed first.');
    const invoiceTotal = await scalar(client, 'SELECT grand_total::text AS v FROM sales_documents WHERE company_id = $1 AND id = $2', [companyId, invoiceCreated.id]);
    if (!invoiceTotal) throw new Error('Seed follow-ups: the on-account invoice is missing.');
    const nameKey = 'sharma traders';
    const stParty =
      (await scalar(client, 'SELECT id::text AS v FROM statement_parties WHERE company_id = $1 AND name_key = $2', [companyId, nameKey])) ??
      (await scalar(
        client,
        `INSERT INTO statement_parties (company_id, name, name_key, party_id, link_source, origin)
         VALUES ($1, 'Sharma Traders', $2, $3, 'user', 'manual') RETURNING id::text AS v`,
        [companyId, nameKey, sharma],
      ))!;
    const uploadId = (await scalar(
      client,
      `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by, parsed_at, row_count)
       VALUES ($1, $2, $3, $4, 1024, $5, 'csv', 'parsed', $6, now(), 1) RETURNING id::text AS v`,
      [companyId, bankId, `demo/${STATEMENT_FILE}`, STATEMENT_FILE, sha(`${companyId}:${STATEMENT_FILE}`), A.accountant.userId],
    ))!;
    const txnId = (await scalar(
      client,
      `INSERT INTO statement_txns
         (company_id, upload_id, bank_account_id, seq, page, txn_date, narration, reference, credit, confidence, balance_mismatch, channel, side, assigned_party_id, assigned_by, assigned_at)
       VALUES ($1, $2, $3, 1, 1, $4, 'NEFT CR SHARMA TRADERS MAINTENANCE', $5, $6::numeric, '0.9800', false, 'neft', 'sales', $7, $8, now()) RETURNING id::text AS v`,
      [companyId, uploadId, bankId, date, `${MARK}-STMT`, invoiceTotal, stParty, A.accountant.userId],
    ))!;
    const postCtx = { userId: A.manager.userId };
    const selection = { mode: 'ids' as const, ids: [txnId] };
    const preview = await statementPosting.previewPost(client, companyId, postCtx, { selection, includeFlagged: false }, A.manager.via);
    await statementPosting.postTxns(
      client,
      companyId,
      postCtx,
      `${KEY}:STMT-ONACCOUNT`,
      {
        selection,
        includeFlagged: false,
        confirmed: true,
        expected: { count: preview.eligible.count, totalDebit: preview.eligible.totalDebit, totalCredit: preview.eligible.totalCredit, selectionToken: preview.eligible.selectionToken },
      },
      A.manager.via,
    );
    created += 1;
  }

  // D5 (A): a manual journal, Dr Discount Allowed / Cr Sharma Traders, 50.00, unsettled.
  const journalMarker = `${MARK}-DISC discount allowed to Sharma Traders`;
  if ((await scalar(client, 'SELECT id::text AS v FROM vouchers WHERE company_id = $1 AND narration = $2 LIMIT 1', [companyId, journalMarker])) === null) {
    await accounting.postVoucher(
      { client, companyId, actor: { userId: A.accountant.userId } },
      {
        type: 'journal',
        date,
        narration: journalMarker,
        lines: [
          { ledgerId: await ledgerId(client, companyId, 'Discount Allowed'), debit: '50.00', credit: '0' },
          { ledgerId: await ledgerId(client, companyId, 'Sharma Traders'), debit: '0', credit: '50.00' },
        ],
      },
      { approvedBy: A.accountant.userId },
    );
    created += 1;
  }

  // D7 (A): a second open purchase order for Karnataka Components, with another place of supply (29, the others carry 27).
  const operatorCtx = ctxOf(client, companyId, A.operator);
  const gadget = await scalar(client, "SELECT id::text AS v FROM items WHERE company_id = $1 AND name = 'Demo Gadget'", [companyId]);
  if (!gadget) throw new Error('Seed follow-ups: item "Demo Gadget" is missing.');
  const po = await purchaseCore.createDraft(
    operatorCtx,
    orders.PURCHASE_ORDER_SPEC,
    {
      date,
      supplierId: await partyId(client, companyId, 'Karnataka Components Pvt Ltd'),
      placeOfSupply: '29',
      supplierReference: `${MARK}-PO`,
      notes: 'Second open order, delivered to the Bengaluru branch',
      lines: [{ itemId: gadget, quantity: '6', rate: '200.00', taxRateId: await taxRateId(client, companyId, '12') }],
    },
    { idempotency: idem('PO-PLACE') },
  );
  if (!po.replayed) {
    await orders.issue(operatorCtx, po.id, { expectedVersion: 1 });
    created += 1;
  }
  return created;
}

// ------------------------------------------------------------------- Company D

async function seedCompanyD(client: PoolClient, companyId: string, owner: Actor): Promise<number> {
  const date = await today(client);
  const ctx = ctxOf(client, companyId, owner);
  let created = 0;

  // D2
  await ensureLedgers(client, companyId, owner);

  // D1: the bank account and ledger, then direct posting of receipts, payments and contras.
  if (!(await scalar(client, "SELECT id::text AS v FROM bank_accounts WHERE company_id = $1 AND name = 'HDFC Current A/c'", [companyId]))) {
    await masters.createBankAccount(
      client,
      companyId,
      { name: 'HDFC Current A/c', bankName: 'HDFC Bank', accountNumber: '50100000043210', ifsc: 'HDFC0001234', branch: 'Pune Branch' },
      { userId: owner.userId },
    );
    created += 1;
  }
  const settingsCtx = { client, companyId, actor: { userId: owner.userId } };
  const view = await settings.getSettings(settingsCtx);
  const direct = ['receipt', 'payment', 'contra'];
  const current = view.review.overrides;
  if (!direct.every((type) => current.some((o) => o.documentType === type && o.policy === 'none'))) {
    const kept = current.filter((o) => !direct.includes(o.documentType));
    await settings.putReviewPolicy(settingsCtx, {
      expectedVersion: view.version,
      policy: view.review.policy,
      overrides: [...kept, ...direct.map((documentType) => ({ documentType, policy: 'none' as const }))],
    });
  }

  const hdfc = await ledgerId(client, companyId, 'HDFC Current A/c');
  const item = await scalar(client, "SELECT id::text AS v FROM items WHERE company_id = $1 AND name = 'Demo Showroom Item'", [companyId]);
  if (!item) throw new Error('Seed follow-ups: item "Demo Showroom Item" is missing; run the sales seed first.');
  const zeroRate = await taxRateId(client, companyId, '0');
  const r18 = await taxRateId(client, companyId, '18');

  // D6: an invoice of 10,000.00 (a 0% line so the total is exact) with 9,950.00 received and allocated (short by 50.00).
  const customer = await ensureParty(client, companyId, owner, { name: 'Kulkarni Interiors', partyType: 'customer', stateCode: '27' });
  const invoice = await salesCore.createDraft(
    ctx,
    invoices.INVOICE_SPEC,
    { date, customerId: customer, notes: `${MARK}-INV short payment example`, lines: [{ itemId: item, quantity: '10', rate: '1000.00', taxRateId: zeroRate, discount: null }] },
    { idempotency: idem('D-INV-SHORT') },
  );
  if (!invoice.replayed) {
    await invoices.post(ctx, invoice.id, { expectedVersion: 1 });
    created += 1;
  }
  if (!(await bankingDocExists(client, companyId, 'D-RCPT-SHORT'))) {
    const receipt = await banking.createDraft(
      ctx,
      'receipt',
      {
        date,
        cashBankLedgerId: hdfc,
        counterparty: { kind: 'party', partyId: customer },
        amount: '9950.00',
        instrument: 'bank_transfer',
        instrumentReference: `${MARK}-SHORT`,
        narration: `${MARK}-SHORT customer short-paid by 50.00`,
        allocations: [{ targetType: 'sales_invoice', targetId: invoice.id, amount: '9950.00' }],
      },
      { idempotency: idem('D-RCPT-SHORT') },
    );
    if (!receipt.replayed) {
      await banking.post(ctx, 'receipt', receipt.id, { expectedVersion: 1 });
      created += 1;
    }
  }

  // D5 (D) and D7 (D): two posted bills from Pune Office Supplies. Bill 1 is matched by an unsettled payment voucher of the same
  // amount; bill 2 carries a debit note that is posted and then voided.
  const supplier = await ensureParty(client, companyId, owner, { name: 'Pune Office Supplies', partyType: 'supplier', stateCode: '27', gstin: '27AABCP1234Q1Z7' });
  const bill = async (key: string, number: string, quantity: string, notes: string): Promise<{ id: string; replayed: boolean }> => {
    const made = await purchaseCore.createDraft(
      ctx,
      bills.BILL_SPEC,
      { date, supplierId: supplier, supplierBillNumber: number, supplierBillDate: date, notes, lines: [{ itemId: item, quantity, rate: '200.00', taxRateId: r18, discount: null }] },
      { idempotency: idem(key) },
    );
    if (!made.replayed) {
      await bills.post(ctx, made.id, { expectedVersion: 1 });
      created += 1;
    }
    return made;
  };
  const bill1 = await bill('D-BILL-ONACCOUNT', 'POS-4081', '10', `${MARK}-BILL1 paid by a payment voucher (matched on account later)`);
  const bill2 = await bill('D-BILL-DN', 'POS-4082', '5', `${MARK}-BILL2 carries the voided debit note`);

  const voucherMarker = `${MARK}-PAY payment to Pune Office Supplies`;
  if ((await scalar(client, 'SELECT id::text AS v FROM vouchers WHERE company_id = $1 AND narration = $2 LIMIT 1', [companyId, voucherMarker]))) {
    // already seeded
  } else {
    const total = await scalar(client, 'SELECT grand_total::text AS v FROM purchase_documents WHERE company_id = $1 AND id = $2', [companyId, bill1.id]);
    if (!total) throw new Error('Seed follow-ups: the on-account bill is missing.');
    await accounting.postVoucher(
      { client, companyId, actor: { userId: owner.userId } },
      {
        type: 'payment',
        date,
        narration: voucherMarker,
        lines: [
          { ledgerId: await ledgerId(client, companyId, 'Pune Office Supplies'), debit: total, credit: '0' },
          { ledgerId: hdfc, debit: '0', credit: total },
        ],
      },
      { approvedBy: owner.userId },
    );
    created += 1;
  }

  const REASON = `${MARK}: price adjustment entered in error, voided.`;
  if ((await scalar(client, `SELECT id::text AS v FROM purchase_documents WHERE company_id = $1 AND doc_type = 'debit_note' AND reason = $2 LIMIT 1`, [companyId, REASON])) === null) {
    const { id } = await debitNotes.createFromBill(ctx, bill2.id, { kind: 'adjustment' });
    const bill2Detail = await purchaseCore.getDetail(ctx, bills.BILL_SPEC, bill2.id);
    const first = bill2Detail.lines[0];
    if (!first) throw new Error('Seed follow-ups: the debit-note bill has no lines.');
    const draft = await purchaseCore.getDetail(ctx, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.updateDraft(ctx, id, { date, kind: 'adjustment', reason: REASON, lines: [{ sourceLineId: first.id, amount: '100.00' }] }, draft.version);
    const ready = await purchaseCore.getDetail(ctx, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.post(ctx, id, { expectedVersion: ready.version });
    const posted = await purchaseCore.getDetail(ctx, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.voidDebitNote(ctx, id, { expectedVersion: posted.version, reason: 'Entered against the wrong bill.' });
    created += 1;
  }
  return created;
}
