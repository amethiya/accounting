-- Down migration for 0024_brands.sql (T-1307).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0024 before 0023.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0024_brands.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700021"
-- Drops the brands table; the seed recreates its rows. Never edit this file or 0024_brands.sql after either has been applied anywhere (HANDOFF section 10).
DROP TABLE brands;
