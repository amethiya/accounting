-- Down migration for 0011_accounting.sql (T-0801).
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0011_accounting.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700008"
-- Never edit this file or 0011_accounting.sql after either has been applied
-- anywhere (HANDOFF §10).
--
-- Destroys every voucher, line, edit-log row, financial year and number series
-- (the books). Only for a scratch or pre-go-live database. Dropping a table
-- drops its triggers, so the no-delete guards do not get in the way.
--
-- Dependency order: view, tables (children first), trigger functions, masters
-- touch-points (constraints, indexes, system_key), enums.

DROP VIEW IF EXISTS posted_voucher_lines;

DROP TABLE IF EXISTS voucher_versions;
DROP TABLE IF EXISTS voucher_lines;
DROP TABLE IF EXISTS vouchers;
DROP TABLE IF EXISTS number_series;
DROP TABLE IF EXISTS financial_years;
DROP TABLE IF EXISTS accounting_settings;

-- Triggers on ledgers / companies are not dropped with the tables above.
DROP TRIGGER IF EXISTS ledgers_opening_lock_guard ON ledgers;
DROP TRIGGER IF EXISTS companies_fy_month_guard ON companies;

DROP FUNCTION IF EXISTS accounting_check_balance();
DROP FUNCTION IF EXISTS accounting_vouchers_guard();
DROP FUNCTION IF EXISTS accounting_vouchers_date_guard();
DROP FUNCTION IF EXISTS accounting_voucher_lines_guard();
DROP FUNCTION IF EXISTS accounting_no_delete();
DROP FUNCTION IF EXISTS accounting_voucher_versions_append_only();
DROP FUNCTION IF EXISTS accounting_ledgers_opening_lock_guard();
DROP FUNCTION IF EXISTS accounting_companies_fy_month_guard();
DROP FUNCTION IF EXISTS accounting_settings_guard();

ALTER TABLE items DROP CONSTRAINT IF EXISTS items_amounts_nonneg;
ALTER TABLE ledgers DROP CONSTRAINT IF EXISTS ledgers_opening_nonneg;
DROP INDEX IF EXISTS ledgers_company_id_key;
DROP INDEX IF EXISTS ledger_groups_company_system_key;
ALTER TABLE ledger_groups DROP COLUMN IF EXISTS system_key;

DROP TYPE IF EXISTS fy_status;
DROP TYPE IF EXISTS voucher_status;
DROP TYPE IF EXISTS voucher_type;
