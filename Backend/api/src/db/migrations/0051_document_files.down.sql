-- Down migration for 0051_document_files.sql (T-2601).
--
-- Run (no built-in down command, see 0004's down file). The stored files under `documents/` are left on disk.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0051_document_files.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700051"

DROP VIEW IF EXISTS company_files_index;
DROP TABLE IF EXISTS document_files;
