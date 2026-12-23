import { boolean, date, integer, numeric, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-4901 (M13). Typing only: constraints, RLS, grants and the section rows are hand-written in 0049_tds_tcs.sql.
 */
export const tdsSections = pgTable(
  'tds_sections',
  {
    code: text('code').notNull(),
    kind: text('kind').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    sortOrder: integer('sort_order').notNull(),
    name: text('name').notNull(),
    statuteRef: text('statute_ref').notNull(),
    oldSection: text('old_section').notNull(),
    rate: numeric('rate', { precision: 7, scale: 4 }).notNull(),
    noPanFloor: numeric('no_pan_floor', { precision: 7, scale: 4 }).notNull(),
    thresholdMode: text('threshold_mode').notNull(),
    thresholdSingle: numeric('threshold_single', { precision: 18, scale: 2 }),
    thresholdAggregate: numeric('threshold_aggregate', { precision: 18, scale: 2 }),
    payeeClass: text('payee_class').notNull().default('any'),
  },
  (t) => [primaryKey({ columns: [t.code, t.effectiveFrom] })],
);

export const tdsSettings = pgTable('tds_settings', {
  companyId: uuid('company_id').primaryKey().references(() => companies.id),
  tan: text('tan'),
  responsibleName: text('responsible_name'),
  responsibleDesignation: text('responsible_designation'),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tdsPartyProfiles = pgTable(
  'tds_party_profiles',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id),
    partyId: uuid('party_id').notNull(),
    kind: text('kind').notNull(),
    sectionCode: text('section_code').notNull(),
    createdBy: uuid('created_by').notNull().references(() => users.id),
    updatedBy: uuid('updated_by').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.partyId, t.kind] })],
);

export const tdsEntries = pgTable('tds_entries', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  kind: text('kind').notNull(),
  partyId: uuid('party_id').notNull(),
  partyName: text('party_name').notNull(),
  partyPan: text('party_pan'),
  sectionCode: text('section_code').notNull(),
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id'),
  sourceNumber: text('source_number'),
  deductionDate: date('deduction_date').notNull(),
  baseAmount: numeric('base_amount', { precision: 18, scale: 2 }).notNull(),
  rate: numeric('rate', { precision: 7, scale: 4 }).notNull(),
  rateReason: text('rate_reason').notNull(),
  certificateNumber: text('certificate_number'),
  taxAmount: numeric('tax_amount', { precision: 18, scale: 2 }).notNull(),
  note: text('note'),
  voucherId: uuid('voucher_id').notNull(),
  clientRef: uuid('client_ref').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tdsExclusions = pgTable(
  'tds_exclusions',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id),
    kind: text('kind').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: uuid('source_id').notNull(),
    reason: text('reason').notNull(),
    note: text('note'),
    createdBy: uuid('created_by').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.kind, t.sourceType, t.sourceId] })],
);

export const tdsDeposits = pgTable('tds_deposits', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  kind: text('kind').notNull(),
  depositDate: date('deposit_date').notNull(),
  taxTotal: numeric('tax_total', { precision: 18, scale: 2 }).notNull(),
  interest: numeric('interest', { precision: 18, scale: 2 }).notNull().default('0'),
  fee: numeric('fee', { precision: 18, scale: 2 }).notNull().default('0'),
  bankLedgerId: uuid('bank_ledger_id').notNull(),
  bsrCode: text('bsr_code'),
  challanSerial: text('challan_serial'),
  voucherId: uuid('voucher_id').notNull(),
  clientRef: uuid('client_ref').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tdsDepositEntries = pgTable(
  'tds_deposit_entries',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id),
    depositId: uuid('deposit_id').notNull(),
    entryId: uuid('entry_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.depositId, t.entryId] })],
);

/** T-5502. Typing only: constraints, RLS and grants are hand-written in 0089_tds_held_back.sql. */
export const tdsHeldBack = pgTable('tds_held_back', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  partyId: uuid('party_id').notNull(),
  partyName: text('party_name').notNull(),
  invoiceId: uuid('invoice_id'),
  invoiceNumber: text('invoice_number'),
  heldOn: date('held_on').notNull(),
  taxAmount: numeric('tax_amount', { precision: 18, scale: 2 }).notNull(),
  note: text('note'),
  voucherId: uuid('voucher_id').notNull(),
  clientRef: uuid('client_ref').notNull(),
  customerTan: text('customer_tan'),
  certificateNumber: text('certificate_number'),
  certificateDate: date('certificate_date'),
  inTaxStatement: boolean('in_tax_statement').notNull().default(false),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
