-- Down migration for 0043_itr_pack_exports.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0043_itr_pack_exports.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700043"
-- Drops the download history.

DROP TABLE IF EXISTS itr_pack_exports;
DROP FUNCTION IF EXISTS itr_pack_exports_is_append_only();
