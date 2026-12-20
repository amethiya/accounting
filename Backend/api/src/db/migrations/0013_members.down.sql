-- Down migration for 0013_members.sql (T-0702).
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0013_members.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700010"
-- Never edit this file or 0013_members.sql after either has been applied anywhere (HANDOFF §10).
DROP TABLE ca_firm_memberships;
ALTER TABLE company_memberships
  DROP CONSTRAINT company_memberships_deactivated_chk,
  DROP COLUMN updated_at,
  DROP COLUMN previous_role_ids,
  DROP COLUMN deactivated_by,
  DROP COLUMN deactivated_at,
  DROP COLUMN status;
DROP TYPE member_status;
ALTER TABLE users DROP COLUMN locale;
