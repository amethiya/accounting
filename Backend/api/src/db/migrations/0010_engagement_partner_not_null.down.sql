-- Down migration for 0010_engagement_partner_not_null.sql (T-0607).
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0010_engagement_partner_not_null.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700007"
-- Never edit this file or 0010_engagement_partner_not_null.sql after either
-- has been applied anywhere (HANDOFF §10).
ALTER TABLE ca_firm_clients ALTER COLUMN partner_id DROP NOT NULL;
