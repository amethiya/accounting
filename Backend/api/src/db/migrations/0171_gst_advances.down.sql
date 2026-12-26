-- Down migration for 0171_gst_advances.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0171_gst_advances.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700171"
-- Destroys the data in these tables; back up first.

DROP TABLE IF EXISTS gst_advance_uses;
DROP TABLE IF EXISTS gst_advances;
