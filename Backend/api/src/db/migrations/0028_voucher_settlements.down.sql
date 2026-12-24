-- Down migration for 0028_voucher_settlements.sql (T-4202).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0028_voucher_settlements.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700025"
-- Destroys every voucher settlement (invoices matched through it reopen). Only for a scratch or pre-go-live database.
-- Never edit this file or 0028_voucher_settlements.sql after either has been applied anywhere.

DROP TABLE IF EXISTS voucher_settlements;
DROP FUNCTION IF EXISTS voucher_settlements_guard();
