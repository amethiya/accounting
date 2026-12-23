import { jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';

/** T-2732 - typing only; `0084_dashboard_layouts.sql` is the source of truth. Only the `dashboard` module writes here. */
export const dashboardLayouts = pgTable(
  'dashboard_layouts',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    dashboard: text('dashboard').notNull(),
    widgets: jsonb('widgets').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dashboard] })],
);
