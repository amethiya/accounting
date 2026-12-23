import { boolean, date, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-1701 - reports (M9). Typing/inference only; `0030_reports.sql` is the source of truth (key CHECK,
 * forced RLS). Only the `reports` module writes here (HANDOFF section 3.1).
 */
export const reportFavourites = pgTable(
  'report_favourites',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id),
    userId: uuid('user_id').notNull().references(() => users.id),
    reportKey: text('report_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.userId, t.reportKey] })],
);

/**
 * T-2005 - who exported which income-tax working papers. Typing only; `0042_year_end_closings.sql` is the source of truth
 * (composite FK, forced RLS, append-only trigger). The file itself is never stored.
 */
export const itrPackExports = pgTable('itr_pack_exports', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  financialYearId: uuid('financial_year_id').notNull(),
  provisional: boolean('provisional').notNull(),
  sections: text('sections').array().notNull(),
  sha256: text('sha256').notNull(),
  bytes: integer('bytes').notNull(),
  exportedBy: uuid('exported_by').notNull().references(() => users.id),
  exportedAt: timestamp('exported_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * T-1712 - payment reminders and follow-ups. Typing/inference only; `0031_payment_tracking.sql` is the source
 * of truth (composite FK to parties, CHECKs, forced RLS). Only the `reports` module writes here.
 */
export const paymentReminders = pgTable('payment_reminders', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  partyId: uuid('party_id').notNull(),
  channel: text('channel').notNull().default('email'),
  recipients: text('recipients').array().notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  includeOpenItems: boolean('include_open_items').notNull(),
  openItemsSnapshot: jsonb('open_items_snapshot'),
  totalDue: numeric('total_due', { precision: 18, scale: 2 }).notNull(),
  status: text('status').notNull().default('queued'),
  failureCode: text('failure_code'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
});

export const paymentFollowUps = pgTable('payment_follow_ups', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  partyId: uuid('party_id').notNull(),
  side: text('side').notNull(),
  dueOn: date('due_on').notNull(),
  note: text('note').notNull(),
  assignedTo: uuid('assigned_to').notNull().references(() => users.id),
  status: text('status').notNull().default('open'),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedBy: uuid('closed_by').references(() => users.id),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentReminderTemplates = pgTable(
  'payment_reminder_templates',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id),
    locale: text('locale').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    updatedBy: uuid('updated_by').notNull().references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.locale] })],
);
