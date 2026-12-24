-- 0036_gst_itc_decisions (T-1906, M12, build step 19): the accountant's manual GSTR-2B to books ITC match decisions.
--
--   * gst_itc_decisions: one row per company and 2B `row_key` (link / accept / ignore). Keyed by row_key, so a decision
--     survives re-uploading a corrected 2B of the same month.
--   * A document can be linked to at most one row (partial unique index).
--   * Forced RLS. Reversible: see 0036_gst_itc_decisions.down.sql.
--> statement-breakpoint

CREATE TABLE gst_itc_decisions (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  row_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('link','accept','ignore')),
  document_type text CHECK (document_type IN ('purchase_bill','debit_note','expense')),
  document_id uuid,
  CHECK ((action = 'link') = (document_id IS NOT NULL AND document_type IS NOT NULL)),
  reason text CHECK (reason IS NULL OR reason IN ('not_our_purchase','duplicate_in_2b','claim_later','other')),
  CHECK (action <> 'ignore' OR reason IS NOT NULL),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  decided_by uuid NOT NULL REFERENCES users(id),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, row_key)
);
--> statement-breakpoint
CREATE UNIQUE INDEX gst_itc_decisions_doc_key ON gst_itc_decisions (company_id, document_type, document_id) WHERE document_id IS NOT NULL;
--> statement-breakpoint

ALTER TABLE gst_itc_decisions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_itc_decisions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_itc_decisions_tenant_isolation ON gst_itc_decisions
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
