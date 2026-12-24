-- Down migration for 0041_audit_log_viewer.sql (T-4701).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0041_audit_log_viewer.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700041"
DROP INDEX IF EXISTS audit_log_request_idx;
DROP INDEX IF EXISTS audit_log_entity_idx;
DROP POLICY IF EXISTS audit_log_read_own_scope ON audit_log;
