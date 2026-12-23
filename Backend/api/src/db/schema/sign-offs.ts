import { boolean, char, date, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { caFirms, companies } from './tenancy.ts';

/** Figures a customer approves. `0108_sign_offs.sql` is the source of truth (checks, guard trigger, forced RLS). */
export const signOffs = pgTable('sign_offs', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  caFirmId: uuid('ca_firm_id')
    .notNull()
    .references(() => caFirms.id),
  kind: text('kind').notNull(),
  period: text('period').notNull(),
  dateFrom: date('date_from').notNull(),
  dateTo: date('date_to').notNull(),
  figures: jsonb('figures').notNull(),
  figuresHash: char('figures_hash', { length: 64 }).notNull(),
  status: text('status').notNull().default('waiting'),
  message: text('message'),
  dueOn: date('due_on'),
  requestedBy: uuid('requested_by')
    .notNull()
    .references(() => users.id),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by').references(() => users.id),
  decidedName: text('decided_name'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decisionNote: text('decision_note'),
  approvalVoid: boolean('approval_void').notNull().default(false),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
