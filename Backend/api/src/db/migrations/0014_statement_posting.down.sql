-- Down migration for 0014_statement_posting.sql (T-0803).
--
-- Fails if any statement row is still posted (its voucher stays in the books):
-- unpost every row first. Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0014_statement_posting.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700011"
-- Never edit this file or 0014_statement_posting.sql after either has been applied anywhere (HANDOFF §10).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM statement_txns WHERE voucher_id IS NOT NULL) THEN
    RAISE EXCEPTION 'statement rows are still posted; unpost them before rolling back 0014';
  END IF;
END $$;
DROP INDEX IF EXISTS statement_txns_company_posted_idx;
DROP INDEX IF EXISTS statement_txns_voucher_key;
ALTER TABLE statement_txns
  DROP CONSTRAINT statement_txns_posted_chk,
  DROP CONSTRAINT statement_txns_batch_fk,
  DROP CONSTRAINT statement_txns_voucher_fk,
  DROP COLUMN post_batch_id,
  DROP COLUMN posted_by,
  DROP COLUMN posted_at,
  DROP COLUMN voucher_id;
DROP TABLE statement_post_batches;
