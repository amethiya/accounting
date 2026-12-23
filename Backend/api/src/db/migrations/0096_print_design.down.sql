-- Down migration for 0096_print_design.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0096_print_design.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700096"
ALTER TABLE company_settings DROP COLUMN IF EXISTS print_design;
