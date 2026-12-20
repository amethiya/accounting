import { boolean, date, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { scopeType } from "./enums.js";
import { users } from "./identity.js";
import { caFirms, companies } from "./tenancy.js";
/**
 * T-1801 — client requests (M42). Typing/inference only; `0032_client_requests.sql` is the source of truth
 * (CHECKs, indexes, the append-only trigger BKR03 on messages, forced RLS with the read-only ca_firm branch).
 * Never feed this file to `drizzle-kit generate` for application. Only the `client-requests` module writes here.
 */
export const clientRequests = pgTable('client_requests', {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
        .notNull()
        .references(() => companies.id, { onDelete: 'restrict' }),
    seq: integer('seq').notNull(),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('open'),
    waitingOn: text('waiting_on').notNull(),
    raisedSide: text('raised_side').notNull(),
    caFirmId: uuid('ca_firm_id')
        .notNull()
        .references(() => caFirms.id),
    title: text('title').notNull(),
    priority: text('priority').notNull().default('normal'),
    dueOn: date('due_on'),
    periodLabel: text('period_label'),
    linkType: text('link_type'),
    linkId: uuid('link_id'),
    linkedSummary: jsonb('linked_summary'),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    lastSharedMessageAt: timestamp('last_shared_message_at', { withTimezone: true }).notNull().defaultNow(),
    sharedMessageCount: integer('shared_message_count').notNull().default(0),
    fileCount: integer('file_count').notNull().default(0),
    lastActorSide: text('last_actor_side').notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: uuid('cancelled_by').references(() => users.id),
    version: integer('version').notNull().default(1),
    createdBy: uuid('created_by')
        .notNull()
        .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('client_requests_company_seq').on(t.companyId, t.seq), unique('client_requests_company_id').on(t.companyId, t.id)]);
export const clientRequestMessages = pgTable('client_request_messages', {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    requestId: uuid('request_id').notNull(),
    kind: text('kind').notNull(),
    event: text('event'),
    visibility: text('visibility').notNull().default('shared'),
    body: text('body'),
    authorId: uuid('author_id')
        .notNull()
        .references(() => users.id),
    authorSide: text('author_side').notNull(),
    authorViaType: scopeType('author_via_type').notNull(),
    authorViaId: uuid('author_via_id'),
    hasFiles: boolean('has_files').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('client_request_messages_company_id').on(t.companyId, t.id)]);
/** T-1802 — files on a request message. `0033_client_request_files.sql` is the source of truth (partial indexes, forced RLS, soft delete only). */
export const clientRequestFiles = pgTable('client_request_files', {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull(),
    requestId: uuid('request_id').notNull(),
    messageId: uuid('message_id').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    uploadedBy: uuid('uploaded_by')
        .notNull()
        .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by').references(() => users.id),
    filePurgedAt: timestamp('file_purged_at', { withTimezone: true }),
});
//# sourceMappingURL=client-requests.js.map