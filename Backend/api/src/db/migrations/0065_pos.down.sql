-- Down migration for 0065_pos.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0065_pos.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700065"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS pos_tenders;
DROP TABLE IF EXISTS pos_sales;
DROP TABLE IF EXISTS pos_cash_moves;
DROP TABLE IF EXISTS pos_shifts;
DROP TABLE IF EXISTS pos_settings;
