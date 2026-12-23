import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * M46, Q-ROLE-11 A: one support colleague asks to read one company; the company approves for at most 24 hours.
 * `0068_platform_staff_support_access.sql` is the source of truth (CHECKs, partial unique index, forced RLS, no DELETE grant).
 */
export const supportAccessStatus = pgEnum('support_access_status', ['requested', 'approved', 'declined', 'withdrawn', 'ended']);

export const supportAccesses = pgTable(
  'support_accesses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id),
    reason: text('reason').notNull(),
    status: supportAccessStatus('status').notNull().default('requested'),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    endedBy: uuid('ended_by').references(() => users.id),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [index('support_accesses_company_idx').on(table.companyId, table.requestedAt)],
);
