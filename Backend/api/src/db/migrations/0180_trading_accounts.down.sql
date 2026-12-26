-- Down migration for 0180_trading_accounts.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0180_trading_accounts.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700180"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS trading_account_ledgers;
DROP TABLE IF EXISTS trading_account_items;
DROP TABLE IF EXISTS trading_accounts;
