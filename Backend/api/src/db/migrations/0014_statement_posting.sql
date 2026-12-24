-- 0014_statement_posting (T-0803): statement rows become payment / receipt vouchers.
--
--   * statement_post_batches: one row per successful post request. It carries
--     the Idempotency-Key and request hash so a replay returns the stored
--     result (D5a). A batch is a record: UPDATE and DELETE are revoked.
--   * statement_txns gains voucher_id / posted_at / posted_by / post_batch_id.
--     The unique index on voucher_id (and the engine's vouchers_live_source_key)
--     make a second voucher for one row impossible (D5b).
--
-- Reversible: see 0014_statement_posting.down.sql.

CREATE TABLE statement_post_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  request_hash char(64) NOT NULL,
  txn_count integer NOT NULL,
  total_debit numeric(18,2) NOT NULL,
  total_credit numeric(18,2) NOT NULL,
  result jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE statement_txns
  ADD COLUMN voucher_id uuid,
  ADD COLUMN posted_at timestamptz,
  ADD COLUMN posted_by uuid REFERENCES users(id),
  ADD COLUMN post_batch_id uuid,
  ADD CONSTRAINT statement_txns_voucher_fk FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  ADD CONSTRAINT statement_txns_batch_fk FOREIGN KEY (company_id, post_batch_id) REFERENCES statement_post_batches (company_id, id),
  ADD CONSTRAINT statement_txns_posted_chk CHECK ((voucher_id IS NULL) = (posted_at IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX statement_txns_voucher_key ON statement_txns (voucher_id) WHERE voucher_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX statement_txns_company_posted_idx ON statement_txns (company_id, voucher_id);
--> statement-breakpoint
REVOKE UPDATE, DELETE ON statement_post_batches FROM books_app;
--> statement-breakpoint
ALTER TABLE statement_post_batches ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE statement_post_batches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY statement_post_batches_tenant_isolation ON statement_post_batches
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
