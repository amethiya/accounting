-- Tax notices typed in by hand, with their papers and reply. The accounting firm reads its own active clients' notices in one
-- list (SELECT only, the same firm branch as 0070); every write needs a session in the client's own company.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE tax_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  tax text NOT NULL CHECK (tax IN ('income_tax', 'gst', 'tds', 'other')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  reference text,
  section text,
  period text,
  received_on date NOT NULL,
  reply_by date NOT NULL,
  demand numeric(18,2) CHECK (demand > 0),
  handler_id uuid REFERENCES users(id),
  notes text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'closed')),
  reply text,
  replied_on date,
  reply_reference text,
  closed_on date,
  outcome text CHECK (outcome IN ('no_demand', 'paid', 'appeal', 'mistake')),
  outcome_note text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  UNIQUE (company_id, id),
  CHECK (reply_by >= received_on),
  CHECK (status <> 'replied' OR (reply IS NOT NULL AND replied_on IS NOT NULL)),
  CHECK ((status = 'closed') = (closed_on IS NOT NULL AND outcome IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE tax_notices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tax_notices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tax_notices_tenant ON tax_notices USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY tax_notices_firm_select ON tax_notices FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = tax_notices.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON tax_notices TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON tax_notices FROM books_app;
--> statement-breakpoint
CREATE INDEX tax_notices_company_status_idx ON tax_notices (company_id, status, reply_by);
--> statement-breakpoint
CREATE TABLE tax_notice_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  notice_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('notice', 'reply', 'support')),
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid REFERENCES users(id),
  FOREIGN KEY (company_id, notice_id) REFERENCES tax_notices (company_id, id)
);
--> statement-breakpoint
ALTER TABLE tax_notice_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tax_notice_files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tax_notice_files_tenant ON tax_notice_files USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY tax_notice_files_firm_select ON tax_notice_files FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = tax_notice_files.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON tax_notice_files TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON tax_notice_files FROM books_app;
--> statement-breakpoint
CREATE INDEX tax_notice_files_notice_idx ON tax_notice_files (company_id, notice_id) WHERE removed_at IS NULL;
