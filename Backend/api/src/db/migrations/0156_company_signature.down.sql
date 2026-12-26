-- Down migration for 0156_company_signature.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700156"
DROP TABLE IF EXISTS company_signatures;
