-- Down migration for 0151_entry_rules.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700151"
ALTER TABLE company_settings DROP COLUMN IF EXISTS entry_rules;
