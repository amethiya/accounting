import { char, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { scopeType } from './enums.ts';
import { users } from './identity.ts';
import { caFirms, companies } from './tenancy.ts';

/** The customer portal. `0077_customer_portal.sql` is the source of truth (checks, partial indexes, forced RLS). */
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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by').references(() => users.id),
  },
  (t) => [unique('customer_uploads_company_id_id_key').on(t.companyId, t.id)],
);
