-- Down migration for 0026_expenses.sql (T-1501).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0026 before 0025.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0026_expenses.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700023"
-- Destroys every expense, expense line, receipt row and recurring profile. Only for a scratch or pre-go-live database.
-- Never edit this file or 0026_expenses.sql after either has been applied anywhere (HANDOFF section 10).
-- Dropping a table drops its triggers, so the guards do not get in the way.

DROP TABLE IF EXISTS expense_receipts;
DROP TABLE IF EXISTS expense_lines;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS expense_recurring_profiles;

DROP FUNCTION IF EXISTS expense_receipts_guard();
DROP FUNCTION IF EXISTS expense_lines_guard();
DROP FUNCTION IF EXISTS expenses_guard();

ALTER TABLE expense_categories DROP CONSTRAINT IF EXISTS expense_categories_company_id_id_key;

DROP TYPE IF EXISTS expense_receipt_status;
DROP TYPE IF EXISTS expense_payment_mode;
DROP TYPE IF EXISTS expense_status;
