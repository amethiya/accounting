-- Down migration for 0033_client_request_files.sql (T-1802).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0033 before 0032.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0033_client_request_files.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700030"
--
-- The original body CHECK is restored NOT VALID: the thread is append-only, so file-only messages written while
-- 0033 was applied stay in place and are exempt; every new row is checked.

DROP TABLE IF EXISTS client_request_files;
ALTER TABLE client_request_messages DROP CONSTRAINT IF EXISTS client_request_messages_body_chk;
ALTER TABLE client_request_messages ADD CONSTRAINT client_request_messages_body_required CHECK (kind = 'event' OR body IS NOT NULL) NOT VALID;
ALTER TABLE client_request_messages DROP COLUMN IF EXISTS has_files;
