-- Down migration for 0060_crm.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0060_crm.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700060"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS lead_stage_history;
DROP TABLE IF EXISTS lead_activities;
DROP TABLE IF EXISTS lead_items;
DROP TABLE IF EXISTS leads;
DROP TABLE IF EXISTS lead_stages;
