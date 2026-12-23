import { integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { scopeType } from './enums.ts';
import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-2601 — the company file store. `0051_document_files.sql` is the source of truth (partial indexes, forced RLS, soft
 * delete only, and the read-only `company_files_index` view over every module's files).
 */
export const documentFiles = pgTable(
  'document_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    folder: text('folder').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    note: text('note'),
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
  (t) => [unique('document_files_company_id').on(t.companyId, t.id)],
);
