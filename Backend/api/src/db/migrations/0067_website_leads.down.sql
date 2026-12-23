-- Down migration for 0067_website_leads.sql (T-5002). Drops every stored demo request.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0067_website_leads.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700067"
DROP TABLE IF EXISTS website_leads;
