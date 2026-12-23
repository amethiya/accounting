-- Down migration for 0079_sign_offs.sql. Every sign-off is lost.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700079"
DROP TABLE IF EXISTS sign_offs;
DROP FUNCTION IF EXISTS sign_offs_guard();
