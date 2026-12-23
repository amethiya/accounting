-- Down migration for 0043_book_imports.sql (T-2101).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0043_book_imports.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700043"
-- Drops the record of every import (the uploaded files stay on disk). What an import put in the books stays there, but can
-- no longer be undone as a whole.

DROP TABLE IF EXISTS book_import_rows;
DROP FUNCTION IF EXISTS book_import_rows_keep_imported();
DROP TABLE IF EXISTS book_imports;
