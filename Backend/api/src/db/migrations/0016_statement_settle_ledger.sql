-- 0016_statement_settle_ledger (T-0804): a statement party may settle to a ledger
-- (Bank Charges, Cash, a salary ledger) instead of a Masters party (Q-ACC-13 A).
--
--   * statement_parties.ledger_id: the settle-to ledger, mutually exclusive with
--     party_id (one link, one meaning).
--
-- NUMBERING: the ticket calls this 0015_statement_settle_ledger; 0015 is taken
-- (invitations), so the next free index is 0016.
-- Reversible: see 0016_statement_settle_ledger.down.sql.

ALTER TABLE statement_parties
  ADD COLUMN ledger_id uuid,
  ADD CONSTRAINT statement_parties_ledger_fk FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  ADD CONSTRAINT statement_parties_one_link_chk CHECK (party_id IS NULL OR ledger_id IS NULL);
--> statement-breakpoint
CREATE INDEX statement_parties_company_ledger_idx ON statement_parties (company_id, ledger_id) WHERE ledger_id IS NOT NULL;
