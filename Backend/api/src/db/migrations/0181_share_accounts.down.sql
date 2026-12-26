-- Down migration for 0181_share_accounts.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0181_share_accounts.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700181"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS share_trades;
DROP TABLE IF EXISTS share_scrips;
