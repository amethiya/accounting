-- Down migration for 0162_item_valuation_methods.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0162_item_valuation_methods.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700162"
-- Destroys what was entered in these columns and tables; back up first.
DROP TABLE IF EXISTS item_valuation_methods;
