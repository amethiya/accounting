-- Down migration for 0012_company_profile.sql (T-0704).
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0012_company_profile.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700009"
-- Never edit this file or 0012_company_profile.sql after either has been applied anywhere (HANDOFF §10).
ALTER TABLE companies
  DROP COLUMN logo_updated_at,
  DROP COLUMN logo_sha256,
  DROP COLUMN logo_content_type,
  DROP COLUMN logo_file_key,
  DROP COLUMN entity_type,
  DROP COLUMN currency,
  DROP COLUMN email,
  DROP COLUMN phone,
  DROP COLUMN pincode,
  DROP COLUMN city,
  DROP COLUMN address_line2,
  DROP COLUMN address_line1;
DROP TYPE company_entity_type;
