-- Down migration for 0027_banking.sql (T-1601).
--
-- Run (no built-in down command, see 0004's down file). Down migrations run in reverse order: 0027 before 0026.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0027_banking.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700024"
-- Destroys every banking document, allocation and reconciliation match. Only for a scratch or pre-go-live database.
-- Never edit this file or 0027_banking.sql after either has been applied anywhere (HANDOFF section 10).
-- Dropping a table drops its triggers, so the no-DELETE guard does not get in the way.

DROP TABLE IF EXISTS bank_recon_match_entries;
DROP TABLE IF EXISTS bank_recon_matches;
DROP TABLE IF EXISTS banking_allocations;
DROP TABLE IF EXISTS banking_documents;

DROP FUNCTION IF EXISTS banking_no_delete();

DROP TYPE IF EXISTS bank_recon_entry_kind;
DROP TYPE IF EXISTS bank_recon_status;
DROP TYPE IF EXISTS bank_recon_method;
DROP TYPE IF EXISTS banking_alloc_release;
DROP TYPE IF EXISTS banking_alloc_effect;
DROP TYPE IF EXISTS banking_alloc_target;
DROP TYPE IF EXISTS banking_instrument;
DROP TYPE IF EXISTS banking_counterparty_kind;
DROP TYPE IF EXISTS banking_origin;
DROP TYPE IF EXISTS banking_doc_status;
DROP TYPE IF EXISTS banking_doc_type;
