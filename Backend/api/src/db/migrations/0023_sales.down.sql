-- Down migration for 0023_sales.sql (T-1301).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0023 before 0022.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0023_sales.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700020"
-- Destroys every sales document, line, recurring profile and ledger default mapping. Only for a scratch or
-- pre-go-live database. Never edit this file or 0023_sales.sql after either has been applied anywhere (HANDOFF section 10).
--
-- The three stock_movement_kind values added by 0023 (sale_out, challan_out, sales_return_in) CANNOT be dropped
-- in PostgreSQL. They are left in place; nothing else breaks (the 0022 down script drops the whole type anyway).
-- Dropping a table drops its triggers, so the guards do not get in the way.

DROP TABLE IF EXISTS sales_document_lines;
DROP TABLE IF EXISTS sales_documents;
DROP TABLE IF EXISTS sales_recurring_profiles;
DROP TABLE IF EXISTS accounting_ledger_defaults;

DROP FUNCTION IF EXISTS sales_lines_guard();
DROP FUNCTION IF EXISTS sales_documents_guard();

ALTER TABLE parties DROP COLUMN IF EXISTS credit_limit;
ALTER TABLE tax_rates DROP CONSTRAINT IF EXISTS tax_rates_company_id_id_key;
ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_company_id_id_key;

DROP TYPE IF EXISTS recurring_pause_reason;
DROP TYPE IF EXISTS recurring_unit;
DROP TYPE IF EXISTS recurring_status;
DROP TYPE IF EXISTS credit_note_kind;
DROP TYPE IF EXISTS quotation_outcome;
DROP TYPE IF EXISTS sales_discount_kind;
DROP TYPE IF EXISTS sales_line_kind;
DROP TYPE IF EXISTS sales_tax_regime;
DROP TYPE IF EXISTS sales_doc_status;
DROP TYPE IF EXISTS sales_doc_type;
