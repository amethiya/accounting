-- Down migration for 0075_usage_daily.sql (M46). The usage counts are removed.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0075_usage_daily.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700075"
DROP TABLE IF EXISTS usage_daily;
