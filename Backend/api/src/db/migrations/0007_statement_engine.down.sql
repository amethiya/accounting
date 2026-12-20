-- Down migration for 0007_statement_engine.sql.
--
-- Drops the five statement tables in reverse FK order, then the twelve enums.
-- Roll back locally (see 0006_masters.down.sql for the reasoning):
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0007_statement_engine.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700004"
--
-- Never edit this file or 0007_statement_engine.sql after either has been
-- applied anywhere — write a new migration instead (HANDOFF §10).

DROP TABLE IF EXISTS "statement_column_mappings";
DROP TABLE IF EXISTS "statement_txns";
DROP TABLE IF EXISTS "statement_party_aliases";
DROP TABLE IF EXISTS "statement_parties";
DROP TABLE IF EXISTS "statement_uploads";

DROP TYPE IF EXISTS "statement_alias_origin";
DROP TYPE IF EXISTS "statement_party_origin";
DROP TYPE IF EXISTS "statement_party_status";
DROP TYPE IF EXISTS "statement_txn_channel";
DROP TYPE IF EXISTS "statement_link_source";
DROP TYPE IF EXISTS "statement_value_source";
DROP TYPE IF EXISTS "statement_side";
DROP TYPE IF EXISTS "statement_balance_check";
DROP TYPE IF EXISTS "statement_mapping_origin";
DROP TYPE IF EXISTS "statement_mapping_source_kind";
DROP TYPE IF EXISTS "statement_file_type";
DROP TYPE IF EXISTS "statement_upload_status";
