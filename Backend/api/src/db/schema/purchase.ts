import { boolean, char, date, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { itemType } from './enums.ts';
import { users } from './identity.ts';
import { salesDiscountKind, salesLineKind, salesTaxRegime } from './sales.ts';
import { companies } from './tenancy.ts';

/**
 * T-1401 — purchase (M6). Typing/inference only; `0025_purchase.sql` is the source of
 * truth (composite FKs, CHECKs, the BKS01 guards, REVOKE DELETE, forced RLS,
 * partial unique indexes). Never feed this file to `drizzle-kit generate` for
 * application. Only the `purchase` module writes here (HANDOFF section 3.1).
 */
export const purchaseDocType = pgEnum('purchase_doc_type', ['purchase_order', 'purchase_bill', 'debit_note']);
export const purchaseDocStatus = pgEnum('purchase_doc_status', ['draft', 'issued', 'posted', 'discarded', 'voided']);
export const purchaseItcEligibility = pgEnum('purchase_itc_eligibility', ['eligible', 'ineligible', 'reversal']);
export const debitNoteKind = pgEnum('debit_note_kind', ['return', 'adjustment']);

const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const rate = (name: string) => numeric(name, { precision: 18, scale: 4 });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const purchaseDocuments = pgTable('purchase_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  docType: purchaseDocType('doc_type').notNull(),
  status: purchaseDocStatus('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  number: text('number'),
  seriesKey: text('series_key'),
  seriesSeq: numeric('series_seq', { precision: 20, scale: 0 }),
  financialYearId: uuid('financial_year_id'),
  date: date('date').notNull(),
  dueDate: date('due_date'),
  expectedDate: date('expected_date'),
  supplierId: uuid('supplier_id').notNull(),
  supplierName: text('supplier_name').notNull(),
  supplierGstin: text('supplier_gstin'),
  supplierStateCode: char('supplier_state_code', { length: 2 }).notNull(),
  supplierAddress: text('supplier_address'),
  supplierBillNumber: text('supplier_bill_number'),
  supplierBillKey: text('supplier_bill_key'),
  supplierBillDate: date('supplier_bill_date'),
  supplierBillFyId: uuid('supplier_bill_fy_id'),
  supplierBillTotal: money('supplier_bill_total'),
  recipientGstin: text('recipient_gstin'),
  recipientStateCode: char('recipient_state_code', { length: 2 }),
  placeOfSupply: char('place_of_supply', { length: 2 }).notNull(),
  taxRegime: salesTaxRegime('tax_regime').notNull(),
  pricesIncludeTax: boolean('prices_include_tax').notNull().default(false),
  roundOffEnabled: boolean('round_off_enabled').notNull().default(true),
  purchaseLedgerId: uuid('purchase_ledger_id'),
  godownId: uuid('godown_id'),
  supplierReference: text('supplier_reference'),
  notes: text('notes'),
  terms: text('terms'),
  grossTotal: money('gross_total').notNull().default('0'),
  discountTotal: money('discount_total').notNull().default('0'),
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
  closedAt: ts('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id),
  closeReason: text('close_reason'),
  debitNoteKind: debitNoteKind('debit_note_kind'),
  originalBillId: uuid('original_bill_id'),
  reason: text('reason'),
  voucherId: uuid('voucher_id'),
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
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const purchaseDocumentLines = pgTable('purchase_document_lines', {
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
  reverseCharge: boolean('reverse_charge').notNull().default(false),
  itcEligibility: purchaseItcEligibility('itc_eligibility').notNull().default('eligible'),
  itcAmount: money('itc_amount').notNull().default('0'),
  costTaxAmount: money('cost_tax_amount').notNull().default('0'),
  stockUnitCost: rate('stock_unit_cost'),
  lineTotal: money('line_total').notNull(),
  sourceDocumentId: uuid('source_document_id'),
  sourceLineId: uuid('source_line_id'),
  lots: jsonb('lots').notNull().default([]),
});

export const purchaseAttachments = pgTable('purchase_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  documentId: uuid('document_id').notNull(),
  storageKey: text('storage_key').notNull(),
  fileName: text('file_name').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: char('sha256', { length: 64 }).notNull(),
  uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  deletedBy: uuid('deleted_by').references(() => users.id),
  deletedAt: ts('deleted_at'),
  filePurgedAt: ts('file_purged_at'),
});
