-- 0051_document_files (T-2601): the company file store (M17, build step 26).
--
--   * document_files: papers kept for the business itself (certificates, agreements, returns ...). Soft delete only
--     (deleted_at); the bytes stay on disk, the same rule as client request files (Q-CP-02 A). Forced RLS.
--   * company_files_index: one read-only list of every live file of a company: document_files plus the files that
--     already belong to bills, expenses, bank statements, GSTR-2B downloads and client requests. security_invoker, so
--     the caller's RLS applies to every table in it. Who may see which row is decided by the documents service.
--   * Reversible: see 0051_document_files.down.sql.
--> statement-breakpoint

CREATE TABLE document_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  folder text NOT NULL CHECK (folder IN ('registration','tax_returns','financials','agreements','loans','insurance','other')),
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
  uploaded_by uuid NOT NULL REFERENCES users(id),
  uploaded_via_type scope_type NOT NULL,
  uploaded_via_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE INDEX document_files_list_idx ON document_files (company_id, created_at DESC) WHERE deleted_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX document_files_dup_idx ON document_files (company_id, sha256) WHERE deleted_at IS NULL;
--> statement-breakpoint
REVOKE DELETE ON document_files FROM books_app;
--> statement-breakpoint

ALTER TABLE document_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE document_files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY document_files_select ON document_files FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY document_files_insert ON document_files FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY document_files_update ON document_files FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

CREATE VIEW company_files_index WITH (security_invoker = true) AS
  SELECT 'store'::text AS source, f.id, f.company_id, f.folder, f.storage_key, f.file_name, f.content_type, f.size_bytes,
         f.note, f.uploaded_by, f.uploaded_via_type::text AS via_type, f.uploaded_via_id AS via_id, f.created_at,
         NULL::text AS parent_type, NULL::uuid AS parent_id, NULL::text AS parent_label,
         false AS internal, NULL::text AS link_type
    FROM document_files f
   WHERE f.deleted_at IS NULL
  UNION ALL
  SELECT 'purchase', a.id, a.company_id, 'purchase_papers', a.storage_key, a.file_name, a.content_type, a.size_bytes,
         NULL, a.uploaded_by, NULL, NULL, a.created_at,
         d.doc_type::text, d.id, concat_ws(' · ', d.supplier_name, coalesce(d.supplier_bill_number, d.number)),
         false, NULL
    FROM purchase_attachments a
    JOIN purchase_documents d ON d.company_id = a.company_id AND d.id = a.document_id
   WHERE a.deleted_at IS NULL
  UNION ALL
  SELECT 'expense', r.id, r.company_id, 'expense_receipts', r.storage_key, r.file_name, r.content_type, r.size_bytes,
         NULL, r.uploaded_by, NULL, NULL, r.created_at,
         CASE WHEN e.id IS NULL THEN 'expense_receipt' ELSE 'expense' END, coalesce(e.id, r.id),
         nullif(concat_ws(' · ', coalesce(e.vendor_name, e.vendor_snapshot_name), e.number), ''),
         false, NULL
    FROM expense_receipts r
    LEFT JOIN expenses e ON e.company_id = r.company_id AND e.id = r.expense_id
   WHERE r.deleted_at IS NULL
  UNION ALL
  SELECT 'statement', s.id, s.company_id, 'bank_statements', s.file_key, s.original_filename,
         CASE s.file_type::text
           WHEN 'pdf' THEN 'application/pdf'
           WHEN 'xlsx' THEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
           WHEN 'xls' THEN 'application/vnd.ms-excel'
           WHEN 'csv' THEN 'text/csv'
           ELSE 'application/octet-stream'
         END,
         s.file_size_bytes, NULL, s.uploaded_by, NULL, NULL, s.created_at,
         'statement_upload', s.id, b.name,
         false, NULL
    FROM statement_uploads s
    LEFT JOIN bank_accounts b ON b.company_id = s.company_id AND b.id = s.bank_account_id
   WHERE s.status <> 'discarded' AND s.file_purged_at IS NULL
  UNION ALL
  SELECT 'gst', g.id, g.company_id, 'gst_2b', g.storage_key, g.file_name,
         CASE g.source_format WHEN 'json' THEN 'application/json' ELSE 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' END,
         g.size_bytes, NULL, g.uploaded_by, NULL, NULL, g.created_at,
         'gst_2b_upload', g.id, g.period,
         false, NULL
    FROM gst_2b_uploads g
   WHERE g.discarded_at IS NULL
  UNION ALL
  SELECT 'request', c.id, c.company_id, 'request_files', c.storage_key, c.file_name, c.content_type, c.size_bytes,
         NULL, c.uploaded_by, m.author_via_type::text, m.author_via_id, c.created_at,
         'client_request', q.id, 'REQ-' || q.seq || ' · ' || q.title,
         m.visibility = 'internal', q.link_type
    FROM client_request_files c
    JOIN client_request_messages m ON m.company_id = c.company_id AND m.id = c.message_id
    JOIN client_requests q ON q.company_id = c.company_id AND q.id = c.request_id
   WHERE c.deleted_at IS NULL AND c.file_purged_at IS NULL;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON company_files_index FROM books_app;
