import { bigint, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
/** T-4205: one row per run of the daily uploaded-file purge. Platform data: no company_id; RLS lets platform scope only. */
export const fileRetentionRuns = pgTable('file_retention_runs', {
    id: uuid('id').primaryKey().defaultRandom(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    trigger: text('trigger').notNull(),
    status: text('status').notNull(),
    statementFiles: integer('statement_files').notNull().default(0),
    receiptFiles: integer('receipt_files').notNull().default(0),
    attachmentFiles: integer('attachment_files').notNull().default(0),
    bytesFreed: bigint('bytes_freed', { mode: 'number' }).notNull().default(0),
    errors: integer('errors').notNull().default(0),
    errorSample: text('error_sample'),
});
//# sourceMappingURL=retention.js.map