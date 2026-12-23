-- 0050_invoice_sharing (M22 scan to pay, M23 sharing).
--
--   * company_settings.upi_id: the company's own UPI ID, printed as a payment code on invoices (NULL = no code)
--   * sales_document_shares: expiring public links to one sales document. Only the SHA-256 of a link's token is stored.
--     Rows are switched off (`revoked_at`), never deleted.
--   * forced RLS (the 0006 pattern)
--
-- Reversible: see 0050_invoice_sharing.down.sql.

ALTER TABLE company_settings ADD COLUMN upi_id text CHECK (upi_id ~ '^[a-zA-Z0-9._-]{2,99}@[a-zA-Z][a-zA-Z0-9]{1,63}$');
--> statement-breakpoint

CREATE TABLE sales_document_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  document_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('link', 'whatsapp', 'email')),
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  view_count integer NOT NULL DEFAULT 0,
  last_viewed_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, document_id) REFERENCES sales_documents (company_id, id)
);
--> statement-breakpoint
CREATE INDEX sales_document_shares_document_idx ON sales_document_shares (company_id, document_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX sales_document_shares_email_idx ON sales_document_shares (company_id, created_at) WHERE channel = 'email';
--> statement-breakpoint

ALTER TABLE sales_document_shares ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sales_document_shares FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sales_document_shares_tenant_isolation ON sales_document_shares
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
REVOKE DELETE ON sales_document_shares FROM books_app;
