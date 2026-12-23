import { boolean, char, date, integer, numeric, pgEnum, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { bankAccounts } from './masters.ts';
import { companies } from './tenancy.ts';

/**
 * T-1601 - banking (M8). Typing/inference only; `0027_banking.sql` is the source of truth
 * (composite FKs, CHECKs, partial unique indexes, the BKS01 no-DELETE guard, REVOKE DELETE,
 * forced RLS). Never feed this file to `drizzle-kit generate` for application. Only the
 * `banking` module writes here (HANDOFF section 3.1); vouchers are written through accounting.
 */
export const bankingDocType = pgEnum('banking_doc_type', ['receipt', 'payment', 'contra']);
export const bankingDocStatus = pgEnum('banking_doc_status', ['draft', 'posted', 'bounced', 'discarded', 'voided']);
export const bankingOrigin = pgEnum('banking_origin', ['banking', 'sales', 'statement']);
export const bankingCounterpartyKind = pgEnum('banking_counterparty_kind', ['party', 'ledger']);
export const bankingInstrument = pgEnum('banking_instrument', ['cash', 'cheque', 'bank_transfer', 'upi', 'card', 'other']);
export const bankingAllocTarget = pgEnum('banking_alloc_target', ['sales_invoice', 'purchase_bill', 'expense']);
export const bankingAllocEffect = pgEnum('banking_alloc_effect', ['settle', 'refund']);
export const bankingAllocRelease = pgEnum('banking_alloc_release', ['reallocated', 'discarded', 'voided', 'bounced']);
export const bankReconMethod = pgEnum('bank_recon_method', ['auto', 'manual', 'manual_date']);
export const bankReconStatus = pgEnum('bank_recon_status', ['live', 'undone']);
export const bankReconEntryKind = pgEnum('bank_recon_entry_kind', ['book', 'statement']);

const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const bankingDocuments = pgTable('banking_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  docType: bankingDocType('doc_type').notNull(),
  status: bankingDocStatus('status').notNull().default('draft'),
  origin: bankingOrigin('origin').notNull().default('banking'),
  version: integer('version').notNull().default(1),
  number: text('number'),
  seriesKey: text('series_key'),
  seriesSeq: numeric('series_seq', { precision: 20, scale: 0 }),
  financialYearId: uuid('financial_year_id'),
  date: date('date').notNull(),
  cashBankLedgerId: uuid('cash_bank_ledger_id').notNull(),
  contraToLedgerId: uuid('contra_to_ledger_id'),
  counterpartyKind: bankingCounterpartyKind('counterparty_kind'),
  partyId: uuid('party_id'),
  counterpartyLedgerId: uuid('counterparty_ledger_id'),
  counterpartyName: text('counterparty_name'),
  amount: money('amount').notNull(),
  allocatedTotal: money('allocated_total').notNull().default('0'),
  onAccountAmount: money('on_account_amount').notNull().default('0'),
  instrument: bankingInstrument('instrument').notNull(),
  instrumentReference: text('instrument_reference'),
  chequeNumber: text('cheque_number'),
  chequeDate: date('cheque_date'),
  chequeBank: text('cheque_bank'),
  presentedOn: date('presented_on'),
  bouncedOn: date('bounced_on'),
  bounceReason: text('bounce_reason'),
  bounceCharges: money('bounce_charges'),
  bounceChargesLedgerId: uuid('bounce_charges_ledger_id'),
  bounceVoucherId: uuid('bounce_voucher_id'),
  reference: text('reference'),
  narration: text('narration'),
  statementTxnId: uuid('statement_txn_id'),
  voucherId: uuid('voucher_id'),
  postedBy: uuid('posted_by').references(() => users.id),
  postedAt: ts('posted_at'),
  approvedBy: uuid('approved_by').references(() => users.id),
  voidedBy: uuid('voided_by').references(() => users.id),
  voidedAt: ts('voided_at'),
  voidReason: text('void_reason'),
  idempotencyKey: text('idempotency_key'),
  idempotencyHash: char('idempotency_hash', { length: 64 }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const bankingAllocations = pgTable('banking_allocations', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  bankingDocumentId: uuid('banking_document_id').notNull(),
  lineNo: smallint('line_no').notNull(),
  targetType: bankingAllocTarget('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  targetNumber: text('target_number').notNull(),
  targetDate: date('target_date').notNull(),
  effect: bankingAllocEffect('effect').notNull(),
  amount: money('amount').notNull(),
  releasedAt: ts('released_at'),
  releasedBy: uuid('released_by').references(() => users.id),
  releaseReason: bankingAllocRelease('release_reason'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const bankReconMatches = pgTable('bank_recon_matches', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  bankAccountId: uuid('bank_account_id').notNull().references(() => bankAccounts.id),
  method: bankReconMethod('method').notNull(),
  clearedOn: date('cleared_on').notNull(),
  bookTotal: money('book_total').notNull(),
  statementTotal: money('statement_total'),
  status: bankReconStatus('status').notNull().default('live'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  undoneBy: uuid('undone_by').references(() => users.id),
  undoneAt: ts('undone_at'),
  undoReason: text('undo_reason'),
});

export const bankReconMatchEntries = pgTable('bank_recon_match_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  matchId: uuid('match_id').notNull(),
  bankAccountId: uuid('bank_account_id').notNull().references(() => bankAccounts.id),
  kind: bankReconEntryKind('kind').notNull(),
  voucherId: uuid('voucher_id'),
  statementTxnId: uuid('statement_txn_id'),
  amount: money('amount').notNull(),
  live: boolean('live').notNull().default(true),
});

/** T-5503. Typing only: constraints, RLS and grants are hand-written in 0090_small_balance_write_offs.sql. */
export const smallBalanceWriteOffs = pgTable('small_balance_write_offs', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  clientRef: uuid('client_ref').notNull(),
  side: text('side').notNull(),
  partyId: uuid('party_id').notNull(),
  partyName: text('party_name').notNull(),
  writtenOn: date('written_on').notNull(),
  ledgerId: uuid('ledger_id').notNull(),
  amount: money('amount').notNull(),
  voucherId: uuid('voucher_id').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const smallBalanceWriteOffItems = pgTable('small_balance_write_off_items', {
  companyId: uuid('company_id').notNull().references(() => companies.id),
  writeOffId: uuid('write_off_id').notNull(),
  targetType: bankingAllocTarget('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  targetNumber: text('target_number').notNull(),
  amount: money('amount').notNull(),
});
