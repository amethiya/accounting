-- Down migration for 0130_phone_app.sql. Run by hand, newest migration first:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0130_phone_app.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700130"

DROP INDEX IF EXISTS notifications_push_queued_idx;
ALTER TABLE notifications DROP COLUMN IF EXISTS push_status;
DROP TABLE IF EXISTS phone_devices;
-- Older code ends every session at sign-in; both kinds simply become one kind again.
ALTER TABLE user_sessions DROP COLUMN IF EXISTS client;
