-- Down migration for 0045_notifications.sql (T-2601). Run by hand, newest migration first:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0045_notifications.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700045"

DROP TABLE IF EXISTS notification_preferences;
DROP TABLE IF EXISTS notifications;
DROP FUNCTION IF EXISTS app_current_user_id();
