-- Down migration for 0093_gst_annual_returns.sql. Drops what was recorded about yearly GST returns. Run by hand:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0093_gst_annual_returns.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700093"
DROP TABLE gst_annual_returns;
