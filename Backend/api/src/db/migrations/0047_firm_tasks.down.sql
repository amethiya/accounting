-- Down migration for 0047_firm_tasks.sql. Drops every firm task and repeating rule. Run by hand:
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0047_firm_tasks.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700047"
DROP TABLE firm_tasks;
DROP TABLE firm_task_rule_clients;
DROP TABLE firm_task_rules;
