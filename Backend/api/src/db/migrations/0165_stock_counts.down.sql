-- Down migration for 0165_stock_counts.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0165_stock_counts.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700165"
-- Destroys what was entered in these columns and tables; back up first.
DROP TABLE IF EXISTS stock_count_lines;
DROP TABLE IF EXISTS stock_counts;
