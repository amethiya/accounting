-- Down migration for 0016_statement_settle_ledger.sql (T-0804).
--
-- Fails if any statement party is still settled to a ledger: unsettle it first
-- (its rows would otherwise lose the account they post to).
-- Run (no built-in down command, see 0004's down file). Down migrations run in
-- reverse order: 0016 before 0015.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0016_statement_settle_ledger.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700013"
-- Never edit this file or 0016_statement_settle_ledger.sql after either has been applied anywhere (HANDOFF §10).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM statement_parties WHERE ledger_id IS NOT NULL) THEN
    RAISE EXCEPTION 'T-0804 down: statement parties are still settled to a ledger. Unsettle them first.';
  END IF;
END $$;
--> statement-breakpoint
DROP INDEX statement_parties_company_ledger_idx;
--> statement-breakpoint
ALTER TABLE statement_parties
  DROP CONSTRAINT statement_parties_one_link_chk,
  DROP CONSTRAINT statement_parties_ledger_fk,
  DROP COLUMN ledger_id;
