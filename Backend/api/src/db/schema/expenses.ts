import { boolean, char, date, integer, jsonb, numeric, pgEnum, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { purchaseItcEligibility } from './purchase.ts';
import { recurringPauseReason, recurringStatus, recurringUnit, salesTaxRegime } from './sales.ts';
import { companies } from './tenancy.ts';

/**
 * T-1501 — expenses (M7). Typing/inference only; `0026_expenses.sql` is the source of
 * truth (composite FKs, CHECKs, the BKS01 guards, REVOKE DELETE, forced RLS,
 * partial unique indexes). Never feed this file to `drizzle-kit generate` for
 * application. Only the `expenses` module writes here (HANDOFF section 3.1).
 */
export const expenseStatus = pgEnum('expense_status', ['draft', 'posted', 'discarded', 'voided']);
export const expensePaymentMode = pgEnum('expense_payment_mode', ['paid', 'payable']);
export const expenseReceiptStatus = pgEnum('expense_receipt_status', ['queued', 'processing', 'extracted', 'failed']);

const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const rate = (name: string) => numeric(name, { precision: 18, scale: 4 });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const expenseRecurringProfiles = pgTable('expense_recurring_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  status: recurringStatus('status').notNull().default('active'),
  pausedReason: recurringPauseReason('paused_reason'),
  partyId: uuid('party_id'),
  template: jsonb('template').notNull(),
  intervalUnit: recurringUnit('interval_unit').notNull(),
  intervalCount: smallint('interval_count').notNull(),
  dayOfMonth: smallint('day_of_month'),
  startDate: date('start_date').notNull(),
  endDate: date('end_date'),
  maxOccurrences: integer('max_occurrences'),
  nextRunDate: date('next_run_date'),
  generatedCount: integer('generated_count').notNull().default(0),
  ownerUserId: uuid('owner_user_id').notNull().references(() => users.id),
  lastRunAt: ts('last_run_at'),
  lastErrorCode: text('last_error_code'),
  lastErrorAt: ts('last_error_at'),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const expenses = pgTable('expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  status: expenseStatus('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  number: text('number'),
  seriesKey: text('series_key'),
  seriesSeq: numeric('series_seq', { precision: 20, scale: 0 }),
  financialYearId: uuid('financial_year_id'),
  date: date('date').notNull(),
  paymentMode: expensePaymentMode('payment_mode').notNull(),
  paidFromLedgerId: uuid('paid_from_ledger_id'),
  partyId: uuid('party_id'),
  dueDate: date('due_date'),
  vendorName: text('vendor_name'),
  vendorGstin: text('vendor_gstin'),
  vendorSnapshotName: text('vendor_snapshot_name'),
  vendorSnapshotGstin: text('vendor_snapshot_gstin'),
  vendorStateCode: char('vendor_state_code', { length: 2 }).notNull(),
  vendorRegistered: boolean('vendor_registered').notNull(),
  vendorBillNumber: text('vendor_bill_number'),
  vendorBillKey: text('vendor_bill_key'),
  vendorBillDate: date('vendor_bill_date'),
  vendorBillFyId: uuid('vendor_bill_fy_id'),
  recipientGstin: text('recipient_gstin'),
  recipientStateCode: char('recipient_state_code', { length: 2 }),
  placeOfSupply: char('place_of_supply', { length: 2 }).notNull(),
  taxRegime: salesTaxRegime('tax_regime').notNull(),
  pricesIncludeTax: boolean('prices_include_tax').notNull().default(true),
  roundOffEnabled: boolean('round_off_enabled').notNull().default(false),
  reference: text('reference'),
  notes: text('notes'),
  grossTotal: money('gross_total').notNull().default('0'),
  taxableTotal: money('taxable_total').notNull().default('0'),
  cgstTotal: money('cgst_total').notNull().default('0'),
  sgstTotal: money('sgst_total').notNull().default('0'),
  igstTotal: money('igst_total').notNull().default('0'),
  cessTotal: money('cess_total').notNull().default('0'),
  rcmTaxTotal: money('rcm_tax_total').notNull().default('0'),
  itcTotal: money('itc_total').notNull().default('0'),
  costTaxTotal: money('cost_tax_total').notNull().default('0'),
  roundOff: money('round_off').notNull().default('0'),
  grandTotal: money('grand_total').notNull().default('0'),
  recurringProfileId: uuid('recurring_profile_id'),
  recurringOccurrence: date('recurring_occurrence'),
  voucherId: uuid('voucher_id'),
  idempotencyKey: text('idempotency_key'),
  idempotencyHash: char('idempotency_hash', { length: 64 }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  postedBy: uuid('posted_by').references(() => users.id),
  postedAt: ts('posted_at'),
  approvedBy: uuid('approved_by').references(() => users.id),
  voidedBy: uuid('voided_by').references(() => users.id),
  voidedAt: ts('voided_at'),
  voidReason: text('void_reason'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const expenseLines = pgTable('expense_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  expenseId: uuid('expense_id').notNull(),
  lineNo: integer('line_no').notNull(),
  categoryId: uuid('category_id').notNull(),
  categoryName: text('category_name').notNull(),
  ledgerId: uuid('ledger_id').notNull(),
  description: text('description'),
  sacCode: text('sac_code'),
  amount: money('amount').notNull(),
  taxRateId: uuid('tax_rate_id'),
  taxRate: rate('tax_rate').notNull().default('0'),
  cessRate: rate('cess_rate').notNull().default('0'),
  cgstRate: rate('cgst_rate').notNull().default('0'),
  sgstRate: rate('sgst_rate').notNull().default('0'),
  igstRate: rate('igst_rate').notNull().default('0'),
  taxableAmount: money('taxable_amount').notNull(),
  cgstAmount: money('cgst_amount').notNull().default('0'),
  sgstAmount: money('sgst_amount').notNull().default('0'),
  igstAmount: money('igst_amount').notNull().default('0'),
  cessAmount: money('cess_amount').notNull().default('0'),
  reverseCharge: boolean('reverse_charge').notNull().default(false),
  itcEligibility: purchaseItcEligibility('itc_eligibility').notNull().default('eligible'),
  itcAmount: money('itc_amount').notNull().default('0'),
  costTaxAmount: money('cost_tax_amount').notNull().default('0'),
  lineTotal: money('line_total').notNull(),
});

export const expenseReceipts = pgTable('expense_receipts', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  expenseId: uuid('expense_id'),
  storageKey: text('storage_key').notNull(),
  fileName: text('file_name').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: char('sha256', { length: 64 }).notNull(),
  status: expenseReceiptStatus('status').notNull().default('queued'),
  extraction: jsonb('extraction'),
  errorCode: text('error_code'),
  attempts: integer('attempts').notNull().default(0),
  processedAt: ts('processed_at'),
  uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  linkedBy: uuid('linked_by').references(() => users.id),
  linkedAt: ts('linked_at'),
  deletedBy: uuid('deleted_by').references(() => users.id),
  deletedAt: ts('deleted_at'),
  filePurgedAt: ts('file_purged_at'),
});
