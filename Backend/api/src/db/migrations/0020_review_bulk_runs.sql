-- 0020_review_bulk_runs (T-1004, M40): the idempotency record and stored result of one bulk-approve request.
--
--   * review_bulk_runs: one row per successful bulk-approve request, written in the SAME transaction as the
--     approvals, so a rolled-back run leaves no row and can be retried with the same key
--   * UNIQUE (company_id, idempotency_key): a replay finds the stored result
--   * forced RLS (company pattern); UPDATE and DELETE revoked (never updated)
--
-- NUMBERING: 0019 is the review engine; this is 0020.
-- Reversible: see 0020_review_bulk_runs.down.sql.

CREATE TABLE review_bulk_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 100),
  request_hash char(64) NOT NULL,
  item_count integer NOT NULL,
  approved_count integer NOT NULL,
  result jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);
--> statement-breakpoint
REVOKE UPDATE, DELETE ON review_bulk_runs FROM books_app;
--> statement-breakpoint
ALTER TABLE review_bulk_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE review_bulk_runs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY review_bulk_runs_tenant_isolation ON review_bulk_runs
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
