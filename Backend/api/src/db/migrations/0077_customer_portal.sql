-- 0077_customer_portal: the customer portal and the accountant's side of it.
--
--   * users.password_expires_at: set while the password was made by someone else (an accountant sharing a login). It must be
--     replaced at the first sign-in, and stops working after this time.
--   * ca_firm_clients.size: how big a customer is to the firm, set by the firm.
--   * portal_logins: who at a customer was given a login by which firm. The access itself is a normal role assignment.
--   * customer_uploads: the papers a customer sends to the accountant, by month and kind. Soft delete only. Forced RLS, with
--     a read-only branch for the firm that serves the company (the same rule as 0070).
--   * company_files_index gains these papers, so they also show in Files.
--   * Reversible: see 0077_customer_portal.down.sql.
--> statement-breakpoint
ALTER TABLE users ADD COLUMN password_expires_at timestamptz;
--> statement-breakpoint
ALTER TABLE ca_firm_clients ADD COLUMN size text CHECK (size IN ('small', 'medium', 'large'));
--> statement-breakpoint

CREATE TABLE portal_logins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  access text NOT NULL CHECK (access IN ('simple', 'full')),
  created_by uuid NOT NULL REFERENCES users(id),
  password_set_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);
--> statement-breakpoint
CREATE INDEX portal_logins_user_idx ON portal_logins (user_id);
--> statement-breakpoint
CREATE INDEX portal_logins_firm_idx ON portal_logins (ca_firm_id, company_id);
--> statement-breakpoint
REVOKE DELETE ON portal_logins FROM books_app;
--> statement-breakpoint
ALTER TABLE portal_logins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE portal_logins FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY portal_logins_select ON portal_logins FOR SELECT
  USING (
    app_is_platform_scope() OR company_id = app_current_company()
    OR (app_current_ca_firm() IS NOT NULL AND ca_firm_id = app_current_ca_firm()
        AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = portal_logins.company_id AND e.status = 'active'))
  );
--> statement-breakpoint
CREATE POLICY portal_logins_insert ON portal_logins FOR INSERT
  WITH CHECK (
    app_is_platform_scope()
    OR (app_current_ca_firm() IS NOT NULL AND ca_firm_id = app_current_ca_firm()
        AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = portal_logins.company_id AND e.status = 'active'))
  );
--> statement-breakpoint
CREATE POLICY portal_logins_update ON portal_logins FOR UPDATE
  USING (
    app_is_platform_scope()
    OR (app_current_ca_firm() IS NOT NULL AND ca_firm_id = app_current_ca_firm()
        AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = portal_logins.company_id AND e.status = 'active'))
  )
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint

CREATE TABLE customer_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('sales_bill', 'purchase_bill', 'expense', 'bank_statement', 'other')),
  period char(7) NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done', 'resend')),
  status_reason text CHECK (status_reason IS NULL OR char_length(status_reason) BETWEEN 1 AND 300),
  status_by uuid REFERENCES users(id),
  status_at timestamptz,
  used_as text CHECK (used_as IN ('statement', 'expense_receipt')),
  used_id uuid,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  uploaded_via_type scope_type NOT NULL,
  uploaded_via_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  CHECK ((used_as IS NULL) = (used_id IS NULL)),
  CHECK (status <> 'resend' OR status_reason IS NOT NULL),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE INDEX customer_uploads_list_idx ON customer_uploads (company_id, created_at DESC) WHERE deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX customer_uploads_new_idx ON customer_uploads (company_id) WHERE deleted_at IS NULL AND status = 'new';
--> statement-breakpoint
CREATE UNIQUE INDEX customer_uploads_dup_idx ON customer_uploads (company_id, sha256) WHERE deleted_at IS NULL;
--> statement-breakpoint
REVOKE DELETE ON customer_uploads FROM books_app;
--> statement-breakpoint
ALTER TABLE customer_uploads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE customer_uploads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY customer_uploads_select ON customer_uploads FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY customer_uploads_firm_select ON customer_uploads FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = customer_uploads.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY customer_uploads_insert ON customer_uploads FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY customer_uploads_update ON customer_uploads FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

CREATE OR REPLACE VIEW company_files_index WITH (security_invoker = true) AS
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
   WHERE c.deleted_at IS NULL AND c.file_purged_at IS NULL
  UNION ALL
  SELECT 'portal', p.id, p.company_id, 'customer_uploads', p.storage_key, p.file_name, p.content_type, p.size_bytes,
         p.note, p.uploaded_by, p.uploaded_via_type::text, p.uploaded_via_id, p.created_at,
         'customer_upload', p.id, p.period,
         false, NULL
    FROM customer_uploads p
   WHERE p.deleted_at IS NULL;
