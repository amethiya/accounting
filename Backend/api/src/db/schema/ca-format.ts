import { date, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-5801 - choices behind the balance sheet in the CA format. Typing/inference only; `0091_ca_balance_sheet.sql` is the
 * source of truth (CHECKs, the ledger's composite FK, forced RLS). Only the `reports` module writes here.
 */
export const caFormatHeads = pgTable(
  'ca_format_heads',
  {
    companyId: uuid('company_id').notNull(),
    ledgerId: uuid('ledger_id').notNull(),
    head: text('head').notNull(),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.ledgerId] })],
);

export const caFormatNotes = pgTable(
  'ca_format_notes',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    yearStart: date('year_start').notNull(),
    key: text('key').notNull(),
    body: text('body').notNull(),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.key, t.yearStart] })],
);
