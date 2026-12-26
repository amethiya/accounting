-- Down migration for 0163_barcode_settings.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0163_barcode_settings.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700163"
-- Destroys what was entered in these columns and tables; back up first.
DROP TABLE IF EXISTS barcode_settings;
