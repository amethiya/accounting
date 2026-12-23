-- Down migration for 0099_job_work.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0099_job_work.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700099"
-- Destroys the data in these tables; back up first. The store for goods with job workers stays, as an ordinary store.
DROP TABLE IF EXISTS job_move_lines;
DROP TABLE IF EXISTS job_moves;
DROP TABLE IF EXISTS job_order_materials;
DROP TABLE IF EXISTS job_orders;
DROP INDEX IF EXISTS godowns_job_work_key;
ALTER TABLE godowns DROP COLUMN IF EXISTS job_work;
