-- Down migration for 0154_sign_in_history.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700154"
DROP INDEX IF EXISTS user_sessions_user_created_idx;
