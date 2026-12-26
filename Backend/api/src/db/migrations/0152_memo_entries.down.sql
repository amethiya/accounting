-- Down migration for 0152_memo_entries.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700152"
DROP TABLE IF EXISTS memo_entries;
