-- 0035_gst_2b (T-1905, M12, build step 19): GSTR-2B uploads and their rows.
--
--   * gst_2b_uploads: one row per uploaded portal file (JSON or xlsx). `is_active` marks the single upload per
--     company and month that matching reads (partial unique index). Never deleted; discard sets discarded_at.
--   * gst_2b_rows: one row per supplier document of an upload, immutable (trigger), `row_key` stable across uploads.
--   * Forced RLS on both tables; no DELETE grant. Reversible: see 0035_gst_2b.down.sql.
--> statement-breakpoint

CREATE TABLE gst_2b_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  period text CHECK (period IS NULL OR period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  source_format text NOT NULL CHECK (source_format IN ('json','xlsx')),
  storage_key text NOT NULL,
  file_name text NOT NULL CHECK (char_length(file_name) <= 255),
  size_bytes integer NOT NULL,
  sha256 char(64) NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','ready','failed')),
  error_code text,
  attempts integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false,
  superseded_by uuid,
  row_count integer NOT NULL DEFAULT 0,
  supplier_count integer NOT NULL DEFAULT 0,
  summary jsonb,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  discarded_at timestamptz,
  discarded_by uuid REFERENCES users(id),
  CHECK (NOT is_active OR (status = 'ready' AND discarded_at IS NULL AND period IS NOT NULL)),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX gst_2b_uploads_active_key ON gst_2b_uploads (company_id, period) WHERE is_active;
--> statement-breakpoint
CREATE INDEX gst_2b_uploads_list_idx ON gst_2b_uploads (company_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX gst_2b_uploads_sha_idx ON gst_2b_uploads (company_id, sha256) WHERE discarded_at IS NULL;
--> statement-breakpoint

CREATE TABLE gst_2b_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  upload_id uuid NOT NULL,
  FOREIGN KEY (company_id, upload_id) REFERENCES gst_2b_uploads (company_id, id) ON DELETE RESTRICT,
  row_key text NOT NULL,
  section text NOT NULL CHECK (section IN ('b2b','b2ba','cdnr','cdnra')),
  doc_type text NOT NULL CHECK (doc_type IN ('invoice','credit_note','debit_note')),
  supplier_gstin text NOT NULL,
  supplier_name text,
  doc_number text NOT NULL,
  doc_number_key text NOT NULL,
  doc_date date NOT NULL,
  original_doc_number text,
  original_doc_date date,
  place_of_supply char(2),
  reverse_charge boolean NOT NULL DEFAULT false,
  itc_available boolean NOT NULL DEFAULT true,
  itc_unavailable_reason text,
  invoice_type text,
  invoice_value numeric(18,2) NOT NULL DEFAULT 0,
  taxable numeric(18,2) NOT NULL DEFAULT 0,
  igst numeric(18,2) NOT NULL DEFAULT 0,
  cgst numeric(18,2) NOT NULL DEFAULT 0,
  sgst numeric(18,2) NOT NULL DEFAULT 0,
  cess numeric(18,2) NOT NULL DEFAULT 0,
  supplier_period text,
  supplier_filing_date date,
  UNIQUE (upload_id, row_key)
);
--> statement-breakpoint
CREATE INDEX gst_2b_rows_match_idx ON gst_2b_rows (company_id, upload_id, supplier_gstin, doc_number_key);
--> statement-breakpoint

-- Rows are immutable: even the table owner cannot change or remove one (same pattern as gst_rules, 0034).
CREATE FUNCTION gst_2b_rows_is_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is immutable', TG_TABLE_NAME USING ERRCODE = 'BKR04';
END $$;
--> statement-breakpoint
CREATE TRIGGER gst_2b_rows_immutable BEFORE UPDATE OR DELETE ON gst_2b_rows FOR EACH ROW EXECUTE FUNCTION gst_2b_rows_is_immutable();
--> statement-breakpoint

-- 0001's default privileges grant DELETE on every new table: take it back (history stays).
REVOKE DELETE ON gst_2b_uploads, gst_2b_rows FROM books_app;
--> statement-breakpoint
REVOKE UPDATE ON gst_2b_rows FROM books_app;
--> statement-breakpoint

ALTER TABLE gst_2b_uploads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_2b_uploads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_2b_uploads_tenant_isolation ON gst_2b_uploads
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE gst_2b_rows ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_2b_rows FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_2b_rows_tenant_isolation ON gst_2b_rows
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
