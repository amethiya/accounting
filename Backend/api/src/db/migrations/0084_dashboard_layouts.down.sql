-- Down migration for 0084_dashboard_layouts.sql (T-2732).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0084_dashboard_layouts.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700084"
DROP TABLE IF EXISTS dashboard_layouts;
