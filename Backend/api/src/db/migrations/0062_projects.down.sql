-- Down migration for 0062_projects.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0062_projects.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700062"
-- Destroys the data in these tables; back up first.

DROP INDEX IF EXISTS voucher_lines_project_idx;
DROP TABLE IF EXISTS project_entries;
DROP TABLE IF EXISTS project_time;
DROP TABLE IF EXISTS project_people;
DROP TABLE IF EXISTS projects;
