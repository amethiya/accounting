import { boolean, char, date, integer, jsonb, numeric, pgEnum, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { itemType } from './enums.ts';
import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-1301 — sales (M5). Typing/inference only; `0023_sales.sql` is the source of
 * truth (composite FKs, CHECKs, the BKS01 guards, REVOKE DELETE, forced RLS,
 * partial unique indexes). Never feed this file to `drizzle-kit generate` for
 * application. Only the `sales` module writes here (HANDOFF section 3.1).
 */
export const salesDocType = pgEnum('sales_doc_type', ['quotation', 'sales_order', 'delivery_challan', 'sales_invoice', 'credit_note', 'proforma_invoice']);
export const salesDocStatus = pgEnum('sales_doc_status', ['draft', 'issued', 'posted', 'discarded', 'voided']);
export const salesTaxRegime = pgEnum('sales_tax_regime', ['intra', 'inter']);
export const salesLineKind = pgEnum('sales_line_kind', ['quantity', 'value']);
export const salesDiscountKind = pgEnum('sales_discount_kind', ['percent', 'amount']);
export const quotationOutcome = pgEnum('quotation_outcome', ['open', 'accepted', 'declined']);
export const creditNoteKind = pgEnum('credit_note_kind', ['return', 'adjustment']);
export const recurringStatus = pgEnum('recurring_status', ['active', 'paused', 'ended']);
export const recurringUnit = pgEnum('recurring_unit', ['week', 'month', 'year']);
export const recurringPauseReason = pgEnum('recurring_pause_reason', ['manual', 'owner_no_access', 'generation_failed']);

const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const rate = (name: string) => numeric(name, { precision: 18, scale: 4 });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const salesRecurringProfiles = pgTable('sales_recurring_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  status: recurringStatus('status').notNull().default('active'),
  pausedReason: recurringPauseReason('paused_reason'),
  customerId: uuid('customer_id').notNull(),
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

export const salesDocuments = pgTable('sales_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  docType: salesDocType('doc_type').notNull(),
  status: salesDocStatus('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  number: text('number'),
  seriesKey: text('series_key'),
  seriesSeq: numeric('series_seq', { precision: 20, scale: 0 }),
  financialYearId: uuid('financial_year_id'),
  date: date('date').notNull(),
  dueDate: date('due_date'),
  validUntil: date('valid_until'),
  customerId: uuid('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  customerGstin: text('customer_gstin'),
  customerStateCode: char('customer_state_code', { length: 2 }).notNull(),
  billingAddress: text('billing_address'),
  shipToName: text('ship_to_name'),
  shipToAddress: text('ship_to_address'),
  shipToStateCode: char('ship_to_state_code', { length: 2 }),
  placeOfSupply: char('place_of_supply', { length: 2 }).notNull(),
  supplierStateCode: char('supplier_state_code', { length: 2 }),
  supplierGstin: text('supplier_gstin'),
  taxRegime: salesTaxRegime('tax_regime').notNull(),
  pricesIncludeTax: boolean('prices_include_tax').notNull().default(false),
  salesLedgerId: uuid('sales_ledger_id'),
  godownId: uuid('godown_id'),
  customerReference: text('customer_reference'),
  customerReferenceDate: date('customer_reference_date'),
  notes: text('notes'),
  terms: text('terms'),
  grossTotal: money('gross_total').notNull().default('0'),
  discountTotal: money('discount_total').notNull().default('0'),
  taxableTotal: money('taxable_total').notNull().default('0'),
  cgstTotal: money('cgst_total').notNull().default('0'),
  sgstTotal: money('sgst_total').notNull().default('0'),
  igstTotal: money('igst_total').notNull().default('0'),
  cessTotal: money('cess_total').notNull().default('0'),
  roundOff: money('round_off').notNull().default('0'),
  grandTotal: money('grand_total').notNull().default('0'),
  quotationOutcome: quotationOutcome('quotation_outcome'),
  closedAt: ts('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id),
  closeReason: text('close_reason'),
  creditNoteKind: creditNoteKind('credit_note_kind'),
  originalInvoiceId: uuid('original_invoice_id'),
  reason: text('reason'),
  recurringProfileId: uuid('recurring_profile_id'),
  recurringOccurrence: date('recurring_occurrence'),
  copiedFromId: uuid('copied_from_id'),
  voucherId: uuid('voucher_id'),
  /** T-6707: TCS on the invoice, inside `grand_total` (`0173_invoice_tcs.sql`). */
  tcsSectionCode: text('tcs_section_code'),
  tcsRate: numeric('tcs_rate', { precision: 7, scale: 4 }),
  tcsBase: money('tcs_base'),
  tcsAmount: money('tcs_amount').notNull().default('0'),
  agentId: uuid('agent_id'),
  agentCommissionPercent: rate('agent_commission_percent'),
  idempotencyKey: text('idempotency_key'),
  idempotencyHash: char('idempotency_hash', { length: 64 }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  issuedBy: uuid('issued_by').references(() => users.id),
  issuedAt: ts('issued_at'),
  approvedBy: uuid('approved_by').references(() => users.id),
  voidedBy: uuid('voided_by').references(() => users.id),
  voidedAt: ts('voided_at'),
  voidReason: text('void_reason'),
  withdrawn: boolean('withdrawn').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const salesDocumentLines = pgTable('sales_document_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  documentId: uuid('document_id').notNull(),
  lineNo: integer('line_no').notNull(),
  lineKind: salesLineKind('line_kind').notNull().default('quantity'),
  itemId: uuid('item_id').notNull(),
  itemName: text('item_name').notNull(),
  itemType: itemType('item_type').notNull(),
  description: text('description'),
  hsnCode: text('hsn_code'),
  unit: text('unit').notNull(),
  godownId: uuid('godown_id'),
  quantity: rate('quantity'),
  /** T-6602, T-6603: how much of the item's own unit one unit of the line holds, and goods given free with it. */
  unitFactor: numeric('unit_factor', { precision: 18, scale: 6 }).notNull().default('1'),
  freeQuantity: rate('free_quantity').notNull().default('0'),
  rate: rate('rate'),
  discountKind: salesDiscountKind('discount_kind'),
  discountValue: rate('discount_value'),
  grossAmount: money('gross_amount').notNull(),
  discountAmount: money('discount_amount').notNull().default('0'),
  taxableAmount: money('taxable_amount').notNull(),
  taxRateId: uuid('tax_rate_id').notNull(),
  taxRate: rate('tax_rate').notNull(),
  cessRate: rate('cess_rate').notNull().default('0'),
  cgstRate: rate('cgst_rate').notNull().default('0'),
  sgstRate: rate('sgst_rate').notNull().default('0'),
  igstRate: rate('igst_rate').notNull().default('0'),
  cgstAmount: money('cgst_amount').notNull().default('0'),
  sgstAmount: money('sgst_amount').notNull().default('0'),
  igstAmount: money('igst_amount').notNull().default('0'),
  cessAmount: money('cess_amount').notNull().default('0'),
  lineTotal: money('line_total').notNull(),
  sourceDocumentId: uuid('source_document_id'),
  sourceLineId: uuid('source_line_id'),
  lots: jsonb('lots').notNull().default([]),
});

/** M23: public links to a sales document (`0050_invoice_sharing.sql`). Only the token's hash is stored; a row is switched off, never deleted. */
export const salesDocumentShares = pgTable('sales_document_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  documentId: uuid('document_id').notNull(),
  channel: text('channel').notNull(),
  tokenHash: char('token_hash', { length: 64 }).notNull(),
  expiresAt: ts('expires_at').notNull(),
  viewCount: integer('view_count').notNull().default(0),
  lastViewedAt: ts('last_viewed_at'),
  revokedAt: ts('revoked_at'),
  revokedBy: uuid('revoked_by').references(() => users.id),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
});

/** Agents and brokers (`0097_sales_agents.sql`). Switched off by `status`, never deleted. */
export const salesAgents = pgTable('sales_agents', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  phone: text('phone'),
  email: text('email'),
  commissionPercent: rate('commission_percent').notNull().default('0'),
  notes: text('notes'),
  status: text('status').notNull().default('active'),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Packing lists (`0095_proforma_packing_lists.sql`): one per sales document, with its boxes and what is in them. */
export const salesPackingLists = pgTable('sales_packing_lists', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  documentId: uuid('document_id').notNull(),
  notes: text('notes'),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const salesPackingBoxes = pgTable('sales_packing_boxes', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  packingListId: uuid('packing_list_id').notNull(),
  boxFrom: integer('box_from').notNull(),
  boxTo: integer('box_to').notNull(),
  packageType: text('package_type').notNull(),
  lengthCm: rate('length_cm'),
  widthCm: rate('width_cm'),
  heightCm: rate('height_cm'),
  netWeightKg: rate('net_weight_kg'),
  grossWeightKg: rate('gross_weight_kg'),
  marks: text('marks'),
});

export const salesPackingBoxItems = pgTable('sales_packing_box_items', {
  companyId: uuid('company_id').notNull(),
  boxId: uuid('box_id').notNull(),
  documentLineId: uuid('document_line_id').notNull(),
  quantity: rate('quantity').notNull(),
});
