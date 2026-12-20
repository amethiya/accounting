-- Down migration for 0015_invitations.sql (T-0703).
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0015_invitations.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700012"
-- Users created by an invitation (status 'invited', no password) are left in place.
-- Never edit this file or 0015_invitations.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE user_invitations;
DROP TYPE invitation_status;
