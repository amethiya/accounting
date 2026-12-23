-- Down migration for 0082_tax_notices.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0082_tax_notices.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700082"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS tax_notice_files;
DROP TABLE IF EXISTS tax_notices;
