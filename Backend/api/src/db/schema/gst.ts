import { boolean, char, date, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { taxRates } from './masters.ts';
import { companies } from './tenancy.ts';

/**
 * T-1901 - GST foundation. Typing/inference only; `0034_gst_foundation.sql` is the source of truth (CHECKs, the
 * append-only trigger BKR04 on gst_rules, forced RLS). Never feed this file to `drizzle-kit generate` for
 * application. Only the `gst` module writes here.
 */

/** Platform data (no company_id): effective-dated statutory values. Append-only. */
export const gstRules = pgTable(
  'gst_rules',
  {
    key: text('key').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    value: text('value').notNull(),
    note: text('note').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.key, t.effectiveFrom] })],
);

/** Platform data: the GST UQC list. */
export const gstUqcCodes = pgTable('gst_uqc_codes', {
  code: text('code').primaryKey(),
  description: text('description').notNull(),
  kind: text('kind').notNull(),
});

export const gstCompanySettings = pgTable('gst_company_settings', {
  companyId: uuid('company_id')
    .primaryKey()
    .references(() => companies.id, { onDelete: 'restrict' }),
  returnFrequency: text('return_frequency').notNull().default('monthly'),
  itcBasis: text('itc_basis').notNull().default('matched_2b'),
  aatoBand: text('aato_band').notNull().default('upto_5cr'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gstRateClassifications = pgTable(
  'gst_rate_classifications',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    taxRateId: uuid('tax_rate_id')
      .notNull()
      .references(() => taxRates.id, { onDelete: 'restrict' }),
    category: text('category').notNull(),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.taxRateId] })],
);

export const gstUnitMappings = pgTable(
  'gst_unit_mappings',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    unit: text('unit').notNull(),
    uqc: text('uqc')
      .notNull()
      .references(() => gstUqcCodes.code),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.unit] })],
);

/**
 * T-1905 - GSTR-2B uploads and rows (`0035_gst_2b.sql` is the source of truth: CHECKs, the single-active partial
 * unique index, the immutable-rows trigger, forced RLS). Only the `gst` module writes here.
 */
export const gst2bUploads = pgTable('gst_2b_uploads', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  period: text('period'),
  sourceFormat: text('source_format').notNull(),
  storageKey: text('storage_key').notNull(),
  fileName: text('file_name').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: char('sha256', { length: 64 }).notNull(),
  status: text('status').notNull().default('queued'),
  errorCode: text('error_code'),
  attempts: integer('attempts').notNull().default(0),
  isActive: boolean('is_active').notNull().default(false),
  supersededBy: uuid('superseded_by'),
  rowCount: integer('row_count').notNull().default(0),
  supplierCount: integer('supplier_count').notNull().default(0),
  summary: jsonb('summary'),
  uploadedBy: uuid('uploaded_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  discardedAt: timestamp('discarded_at', { withTimezone: true }),
  discardedBy: uuid('discarded_by').references(() => users.id),
});

export const gst2bRows = pgTable('gst_2b_rows', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  uploadId: uuid('upload_id').notNull(),
  rowKey: text('row_key').notNull(),
  section: text('section').notNull(),
  docType: text('doc_type').notNull(),
  supplierGstin: text('supplier_gstin').notNull(),
  supplierName: text('supplier_name'),
  docNumber: text('doc_number').notNull(),
  docNumberKey: text('doc_number_key').notNull(),
  docDate: date('doc_date').notNull(),
  originalDocNumber: text('original_doc_number'),
  originalDocDate: date('original_doc_date'),
  placeOfSupply: char('place_of_supply', { length: 2 }),
  reverseCharge: boolean('reverse_charge').notNull().default(false),
  itcAvailable: boolean('itc_available').notNull().default(true),
  itcUnavailableReason: text('itc_unavailable_reason'),
  invoiceType: text('invoice_type'),
  invoiceValue: numeric('invoice_value', { precision: 18, scale: 2 }).notNull().default('0'),
  taxable: numeric('taxable', { precision: 18, scale: 2 }).notNull().default('0'),
  igst: numeric('igst', { precision: 18, scale: 2 }).notNull().default('0'),
  cgst: numeric('cgst', { precision: 18, scale: 2 }).notNull().default('0'),
  sgst: numeric('sgst', { precision: 18, scale: 2 }).notNull().default('0'),
  cess: numeric('cess', { precision: 18, scale: 2 }).notNull().default('0'),
  supplierPeriod: text('supplier_period'),
  supplierFilingDate: date('supplier_filing_date'),
});

/**
 * T-1906 - manual GSTR-2B to books ITC match decisions (`0036_gst_itc_decisions.sql` is the source of truth). Keyed by
 * the 2B `row_key` so a decision survives a re-upload of the same month. Only the `gst` module writes here.
 */
export const gstItcDecisions = pgTable(
  'gst_itc_decisions',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    rowKey: text('row_key').notNull(),
    action: text('action').notNull(),
    documentType: text('document_type'),
    documentId: uuid('document_id'),
    reason: text('reason'),
    note: text('note'),
    decidedBy: uuid('decided_by')
      .notNull()
      .references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.rowKey] })],
);

/**
 * T-1908 - the status of each company's GSTR-1 / GSTR-3B per period, with the snapshot of what was prepared or filed
 * (`0038_gst_return_periods.sql` is the source of truth). The voucher ids are filled by T-1909. Only the `gst` module writes.
 */
export const gstReturnPeriods = pgTable('gst_return_periods', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  returnType: text('return_type').notNull(),
  period: text('period').notNull(),
  status: text('status').notNull(),
  snapshot: jsonb('snapshot'),
  snapshotHash: char('snapshot_hash', { length: 64 }),
  preparedAt: timestamp('prepared_at', { withTimezone: true }),
  preparedBy: uuid('prepared_by').references(() => users.id),
  filedAt: timestamp('filed_at', { withTimezone: true }),
  filedBy: uuid('filed_by').references(() => users.id),
  filedOn: date('filed_on'),
  arn: text('arn'),
  note: text('note'),
  setoffVoucherId: uuid('setoff_voucher_id'),
  paymentVoucherId: uuid('payment_voucher_id'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Append-only history of the transitions (trigger BKR04). */
export const gstReturnPeriodEvents = pgTable('gst_return_period_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  periodId: uuid('period_id').notNull(),
  action: text('action').notNull(),
  snapshotHash: char('snapshot_hash', { length: 64 }),
  snapshot: jsonb('snapshot'),
  reason: text('reason'),
  actorId: uuid('actor_id')
    .notNull()
    .references(() => users.id),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

/** T-5803 - where the yearly return (GSTR-9) of each company stands; `0093_gst_annual_returns.sql` is the source of truth. */
export const gstAnnualReturns = pgTable('gst_annual_returns', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  fyStart: smallint('fy_start').notNull(),
  need: text('need').notNull().default('auto'),
  status: text('status').notNull().default('not_started'),
  filedOn: date('filed_on'),
  arn: text('arn'),
  reconciliationFiled: boolean('reconciliation_filed').notNull().default(false),
  note: text('note'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
