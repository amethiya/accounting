-- Down migration for 0035_gst_2b.sql (T-1905).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0035_gst_2b.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700032"
-- Drops every company's uploaded GSTR-2B rows and upload records (the stored files stay on disk).
-- Never edit this file or 0035_gst_2b.sql after either has been applied anywhere.

DROP TRIGGER IF EXISTS gst_2b_rows_immutable ON gst_2b_rows;
DROP FUNCTION IF EXISTS gst_2b_rows_is_immutable();
DROP TABLE IF EXISTS gst_2b_rows;
DROP TABLE IF EXISTS gst_2b_uploads;
