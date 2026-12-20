-- Down migration for 0025_purchase.sql (T-1401).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0025 before 0024.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0025_purchase.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700022"
-- Destroys every purchase document, line and attachment row. Only for a scratch or pre-go-live database.
-- Never edit this file or 0025_purchase.sql after either has been applied anywhere (HANDOFF section 10).
--
-- The two stock_movement_kind values added by 0025 (purchase_in, purchase_return_out) CANNOT be dropped
-- in PostgreSQL. They are left in place; nothing else breaks (the 0022 down script drops the whole type anyway).
-- Dropping a table drops its triggers, so the guards do not get in the way.

DROP TABLE IF EXISTS purchase_attachments;
DROP TABLE IF EXISTS purchase_document_lines;
DROP TABLE IF EXISTS purchase_documents;

DROP FUNCTION IF EXISTS purchase_attachments_guard();
DROP FUNCTION IF EXISTS purchase_lines_guard();
DROP FUNCTION IF EXISTS purchase_documents_guard();

DROP TYPE IF EXISTS debit_note_kind;
DROP TYPE IF EXISTS purchase_itc_eligibility;
DROP TYPE IF EXISTS purchase_doc_status;
DROP TYPE IF EXISTS purchase_doc_type;
