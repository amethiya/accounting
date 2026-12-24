import { boolean, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { users, userSessions } from './identity.ts';
import { caFirms, companies } from './tenancy.ts';

/**
 * T-2601 - alerts (M16). Typing/inference only; `0045_notifications.sql` is the source of truth (CHECKs, partial
 * indexes, forced RLS). Only the `notifications` module writes here.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    caFirmId: uuid('ca_firm_id').references(() => caFirms.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    entityId: uuid('entity_id'),
    params: jsonb('params').notNull().default({}),
    link: jsonb('link').notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    inApp: boolean('in_app').notNull().default(true),
    emailStatus: text('email_status').notNull().default('none'),
    pushStatus: text('push_status').notNull().default('none'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [unique('notifications_user_id_dedupe_key_key').on(t.userId, t.dedupeKey)],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    inApp: boolean('in_app').notNull(),
    email: boolean('email').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.topic] })],
);

/** T-5902: where a signed-in phone gets its alerts. `0130_phone_app.sql`. */
export const phoneDevices = pgTable('phone_devices', {
  sessionId: uuid('session_id')
    .primaryKey()
    .references(() => userSessions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  platform: text('platform').notNull(),
  locale: text('locale').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
