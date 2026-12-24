-- Down migration for 0120_ai.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0120_ai.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700120"
-- Destroys the AI key, the customers' agreements and the record of every answer; back up first.

DROP TABLE IF EXISTS ai_runs;
DROP TABLE IF EXISTS ai_agreements;
DROP TABLE IF EXISTS ai_settings;
