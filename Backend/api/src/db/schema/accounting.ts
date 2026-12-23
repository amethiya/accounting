import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { fyStatus, voucherStatus, voucherType } from './enums.ts';
import { users } from './identity.ts';
import { ledgers } from './masters.ts';
import { companies } from './tenancy.ts';

/**
 * T-0801 — the accounting core: books settings, financial years, vouchers,
 * voucher lines, the edit log. Typing/inference only; `0011_accounting.sql`
 * is hand-written (deferred constraint triggers, guards, RLS and the
 * `posted_voucher_lines` view are not something `drizzle-kit generate`
 * produces) and is the source of truth. Never feed this file to
 * `drizzle-kit generate` for application.
 *
 * Only the `accounting` module writes these tables (HANDOFF §3.1, §9.12).
 * Money is NUMERIC(18,2), a string end to end (HANDOFF §9.7).
 */

export const accountingSettings = pgTable('accounting_settings', {
  companyId: uuid('company_id')
    .primaryKey()
    .references(() => companies.id, { onDelete: 'restrict' }),
  booksStartDate: date('books_start_date').notNull(),
  lockedThrough: date('locked_through'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
});

export const financialYears = pgTable(
  'financial_years',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    label: text('label').notNull(),
    status: fyStatus('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('financial_years_company_start_key').on(table.companyId, table.startDate),
    uniqueIndex('financial_years_company_id_key').on(table.companyId, table.id),
  ],
);

export const vouchers = pgTable(
  'vouchers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    financialYearId: uuid('financial_year_id')
      .notNull()
      .references(() => financialYears.id),
    voucherType: voucherType('voucher_type').notNull(),
    status: voucherStatus('status').notNull().default('draft'),
    voucherDate: date('voucher_date').notNull(),
    number: text('number'),
    numberSeq: bigint('number_seq', { mode: 'bigint' }),
    seriesKey: text('series_key'),
    narration: text('narration'),
    reference: text('reference'),
    referenceDate: date('reference_date'),
    version: integer('version').notNull().default(1),
    sourceModule: text('source_module').notNull().default('accounting'),
    sourceType: text('source_type'),
    sourceId: uuid('source_id'),
    sourceGroupId: uuid('source_group_id'),
    reversesVoucherId: uuid('reverses_voucher_id'),
    idempotencyKey: text('idempotency_key'),
    idempotencyHash: char('idempotency_hash', { length: 64 }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    postedBy: uuid('posted_by').references(() => users.id),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => users.id),
    voidedBy: uuid('voided_by').references(() => users.id),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidReason: text('void_reason'),
  },
  (table) => [
    uniqueIndex('vouchers_company_id_key').on(table.companyId, table.id),
    uniqueIndex('vouchers_company_number_key')
      .on(table.companyId, table.number)
      .where(sql`${table.number} is not null`),
    uniqueIndex('vouchers_live_source_key')
      .on(table.companyId, table.sourceType, table.sourceId)
      .where(sql`${table.status} = 'posted' and ${table.sourceId} is not null`),
    uniqueIndex('vouchers_live_reversal_key')
      .on(table.companyId, table.reversesVoucherId)
      .where(sql`${table.status} = 'posted' and ${table.reversesVoucherId} is not null`),
    uniqueIndex('vouchers_idempotency_key')
      .on(table.companyId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index('vouchers_company_status_type_idx').on(table.companyId, table.status, table.voucherType),
  ],
);

export const voucherLines = pgTable(
  'voucher_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    voucherId: uuid('voucher_id')
      .notNull()
      .references(() => vouchers.id),
    voucherVersion: integer('voucher_version').notNull(),
    lineNo: smallint('line_no').notNull(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id),
    debit: numeric('debit', { precision: 18, scale: 2 }).notNull().default('0'),
    credit: numeric('credit', { precision: 18, scale: 2 }).notNull().default('0'),
    lineNarration: text('line_narration'),
    /** Nullable now; the FKs are added by M33 / M21 (2026-08-26 decision). */
    projectId: uuid('project_id'),
    costCentreId: uuid('cost_centre_id'),
    supersededAt: timestamp('superseded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('voucher_lines_current_line_key')
      .on(table.voucherId, table.lineNo)
      .where(sql`${table.supersededAt} is null`),
    index('voucher_lines_company_ledger_idx')
      .on(table.companyId, table.ledgerId)
      .where(sql`${table.supersededAt} is null`),
  ],
);

export const voucherVersions = pgTable(
  'voucher_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    voucherId: uuid('voucher_id')
      .notNull()
      .references(() => vouchers.id),
    version: integer('version').notNull(),
    event: text('event').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    reason: text('reason'),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('voucher_versions_voucher_version_event_key').on(table.voucherId, table.version, table.event)],
);

/** T-1301 D7: logical ledger key (sales, output_cgst, ...) -> the company's ledger. Migration 0023 is the source of truth. */
export const accountingLedgerDefaults = pgTable(
  'accounting_ledger_defaults',
  {
    companyId: uuid('company_id').notNull(),
    key: text('key').notNull(),
    ledgerId: uuid('ledger_id').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('accounting_ledger_defaults_pkey_typing').on(table.companyId, table.key)],
);

/**
 * T-2001: one row per close of a financial year. Typing only; `0042_year_end_closings.sql` is the source of truth (one live
 * close per year, forced RLS, and a trigger that allows no change but the reopen fields).
 */
export const financialYearClosings = pgTable(
  'financial_year_closings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    financialYearId: uuid('financial_year_id').notNull(),
    status: text('status').notNull().default('closed'),
    entityType: text('entity_type').notNull(),
    netProfit: numeric('net_profit', { precision: 18, scale: 2 }).notNull(),
    closingStock: numeric('closing_stock', { precision: 18, scale: 2 }).notNull(),
    transferVoucherId: uuid('transfer_voucher_id').references(() => vouchers.id),
    appropriation: jsonb('appropriation').notNull(),
    acknowledgedWarnings: jsonb('acknowledged_warnings').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    snapshotHash: text('snapshot_hash').notNull(),
    lockBeforeClose: date('lock_before_close'),
    lockAfterClose: date('lock_after_close').notNull(),
    note: text('note'),
    closedBy: uuid('closed_by').notNull().references(() => users.id),
    closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
    reopenedBy: uuid('reopened_by').references(() => users.id),
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    reopenReason: text('reopen_reason'),
  },
  (table) => [uniqueIndex('financial_year_closings_one_closed').on(table.companyId, table.financialYearId).where(sql`${table.status} = 'closed'`)],
);
