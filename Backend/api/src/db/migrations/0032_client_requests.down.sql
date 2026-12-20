-- Down migration for 0032_client_requests.sql (T-1801).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0032 before 0031.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0032_client_requests.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700029"

DROP TRIGGER IF EXISTS client_request_messages_append_only ON client_request_messages;
DROP TABLE IF EXISTS client_request_messages;
DROP TABLE IF EXISTS client_requests;
DROP FUNCTION IF EXISTS client_request_messages_is_append_only();
