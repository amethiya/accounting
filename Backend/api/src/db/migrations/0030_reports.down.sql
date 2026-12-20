-- Down migration for 0030_reports.sql (T-1701).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0030 before 0029.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0030_reports.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700027"

DROP TABLE IF EXISTS report_favourites;
