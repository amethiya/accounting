import { boolean, date, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-2101 - book imports. Typing/inference only; `0043_book_imports.sql` is the source of truth (CHECKs, the keep-imported
 * trigger, forced RLS). Never feed this file to `drizzle-kit generate` for application. Only the `imports` module writes here.
 */
export const bookImports = pgTable('book_imports', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  purpose: text('purpose').notNull().default('books'),
  source: text('source').notNull(),
  status: text('status').notNull().default('queued'),
  version: integer('version').notNull().default(1),
  round: integer('round').notNull().default(0),
  files: jsonb('files').notNull(),
  mapping: jsonb('mapping').notNull(),
  analysis: jsonb('analysis'),
  leaveOutProblems: boolean('leave_out_problems').notNull().default(false),
  errorCode: text('error_code'),
  errorParams: jsonb('error_params'),
  progressDone: integer('progress_done').notNull().default(0),
  progressTotal: integer('progress_total').notNull().default(0),
  result: jsonb('result'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  confirmedBy: uuid('confirmed_by').references(() => users.id),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  undoneBy: uuid('undone_by').references(() => users.id),
  undoneAt: timestamp('undone_at', { withTimezone: true }),
  undoReason: text('undo_reason'),
});

export const bookImportRows = pgTable('book_import_rows', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  importId: uuid('import_id').notNull(),
  seq: integer('seq').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  detail: text('detail').notNull(),
  rowDate: date('row_date'),
  amount: numeric('amount', { precision: 18, scale: 2 }),
  side: text('side'),
  action: text('action').notNull(),
  hasError: boolean('has_error').notNull().default(false),
  hasWarning: boolean('has_warning').notNull().default(false),
  issues: jsonb('issues').notNull(),
  payload: jsonb('payload').notNull(),
  sourceKey: text('source_key'),
  targetId: uuid('target_id'),
  before: jsonb('before'),
});
