-- Down migration for 0083_cash_plan.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0083_cash_plan.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700083"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS cash_plan_items;
DROP TABLE IF EXISTS cash_plan_settings;
