-- Down migration for 0094_firm_task_steps_comments.sql. Drops every step and comment on firm tasks. Run by hand:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0094_firm_task_steps_comments.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700094"
DROP TABLE firm_task_comments;
DROP TABLE firm_task_steps;
ALTER TABLE firm_tasks DROP CONSTRAINT firm_tasks_id_firm_key;
