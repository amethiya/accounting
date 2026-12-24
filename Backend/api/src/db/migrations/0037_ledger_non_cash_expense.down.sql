-- Down migration for 0037_ledger_non_cash_expense.sql (T-1705).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0037_ledger_non_cash_expense.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700034"
-- Drops every ledger's non-cash flag (the cash flow then shows no add-back until it is set again). Never edit 0037_ledger_non_cash_expense.sql once applied.
ALTER TABLE "ledgers" DROP COLUMN "is_non_cash_expense";
