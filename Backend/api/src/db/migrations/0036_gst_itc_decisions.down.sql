-- Down migration for 0036_gst_itc_decisions.sql (T-1906).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0036_gst_itc_decisions.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700033"
-- Drops every company's manual ITC match decisions. Never edit this file or 0036_gst_itc_decisions.sql once applied.

DROP TABLE IF EXISTS gst_itc_decisions;
