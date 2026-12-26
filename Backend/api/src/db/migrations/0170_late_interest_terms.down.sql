-- Down migration for 0170_late_interest_terms.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0170_late_interest_terms.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700170"
-- Destroys the data in this table; back up first.

DROP TABLE IF EXISTS late_interest_terms;
