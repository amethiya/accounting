import { boolean, char, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { scopeType } from './enums.ts';
import { users } from './identity.ts';
import { caFirms, companies } from './tenancy.ts';

/** The customer portal. `0072_customer_portal.sql` is the source of truth (checks, partial indexes, forced RLS). */
export const portalLogins = pgTable(
  'portal_logins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    caFirmId: uuid('ca_firm_id')
      .notNull()
      .references(() => caFirms.id),
    access: text('access').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    passwordSetAt: timestamp('password_set_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('portal_logins_company_id_user_id_key').on(t.companyId, t.userId)],
);

export const customerUploads = pgTable(
  'customer_uploads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    kind: text('kind').notNull(),
    period: char('period', { length: 7 }).notNull(),
    note: text('note'),
    storageKey: text('storage_key').notNull().unique(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    status: text('status').notNull().default('new'),
    statusReason: text('status_reason'),
    statusBy: uuid('status_by').references(() => users.id),
    statusAt: timestamp('status_at', { withTimezone: true }),
    usedAs: text('used_as'),
    usedId: uuid('used_id'),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id),
    uploadedViaType: scopeType('uploaded_via_type').notNull(),
    uploadedViaId: uuid('uploaded_via_id'),
    source: text('source').notNull().default('app'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by').references(() => users.id),
  },
  (t) => [unique('customer_uploads_company_id_id_key').on(t.companyId, t.id)],
);

/** The monthly paper list. `0078_monthly_paper_list.sql` is the source of truth. */
export const firmPaperLists = pgTable('firm_paper_lists', {
  caFirmId: uuid('ca_firm_id')
    .primaryKey()
    .references(() => caFirms.id),
  enabled: boolean('enabled').notNull().default(false),
  kinds: text('kinds').array().notNull(),
  dueDay: integer('due_day').notNull(),
  startMonth: char('start_month', { length: 7 }).notNull(),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const companyPaperLists = pgTable('company_paper_lists', {
  companyId: uuid('company_id')
    .primaryKey()
    .references(() => companies.id),
  mode: text('mode').notNull(),
  kinds: text('kinds').array(),
  dueDay: integer('due_day'),
  startMonth: char('start_month', { length: 7 }),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paperMonths = pgTable(
  'paper_months',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    period: char('period', { length: 7 }).notNull(),
    kind: text('kind').notNull(),
    state: text('state').notNull(),
    note: text('note'),
    markedBy: uuid('marked_by')
      .notNull()
      .references(() => users.id),
    markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.period, t.kind] })],
);

/** Messages received by WhatsApp. `0080_whatsapp_papers.sql` is the source of truth. */
export const whatsappMessages = pgTable('whatsapp_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  providerId: text('provider_id').notNull().unique(),
  fromMobile: text('from_mobile'),
  type: text('type').notNull(),
  body: text('body'),
  mediaId: text('media_id'),
  fileName: text('file_name'),
  state: text('state').notNull().default('received'),
  userId: uuid('user_id').references(() => users.id),
  companyId: uuid('company_id').references(() => companies.id),
  uploadId: uuid('upload_id'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
