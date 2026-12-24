-- Down migration for 0038_gst_return_periods.sql (T-1908).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0038_gst_return_periods.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700035"
-- Drops every company's return period status, snapshots and history. Never edit this file or
-- 0038_gst_return_periods.sql once applied.

DROP POLICY IF EXISTS gst_company_settings_firm_select ON gst_company_settings;
DROP TRIGGER IF EXISTS gst_return_period_events_append_only ON gst_return_period_events;
DROP FUNCTION IF EXISTS gst_return_period_events_is_append_only();
DROP TABLE IF EXISTS gst_return_period_events;
DROP TABLE IF EXISTS gst_return_periods;
