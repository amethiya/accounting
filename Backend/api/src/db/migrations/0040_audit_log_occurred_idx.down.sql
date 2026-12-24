-- Down migration for 0040_audit_log_occurred_idx.sql (T-2704).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0040_audit_log_occurred_idx.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700040"
DROP INDEX IF EXISTS audit_log_action_occurred_idx;
DROP INDEX IF EXISTS audit_log_occurred_idx;
