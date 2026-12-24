-- M43: a partner bills its own clients. Plans, subscriptions and bills of a partner already fit migration 0044; this adds
-- the partner's own ("house") company, in whose books its fees are invoiced with GST (Q-PLAN-06 A).
--
-- NUMBERING: 0068 and 0069 are reserved for the partner firms work.

ALTER TABLE billing_settings
  ADD COLUMN house_company_id uuid REFERENCES companies(id),
  ADD CONSTRAINT billing_settings_house_chk CHECK (house_company_id IS NULL OR issuer_type = 'partner');
--> statement-breakpoint
CREATE INDEX billing_settings_house_idx ON billing_settings (house_company_id) WHERE house_company_id IS NOT NULL;
--> statement-breakpoint

-- Which sales invoice was made for which bill. History: a discarded or voided invoice keeps its row, and the bill can then
-- be invoiced again. The service locks the bill, so two people cannot invoice it twice.
CREATE TABLE billing_fee_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_invoice_id uuid NOT NULL REFERENCES billing_invoices(id),
  company_id uuid NOT NULL REFERENCES companies(id),
  sales_document_id uuid NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, sales_document_id) REFERENCES sales_documents(company_id, id)
);
--> statement-breakpoint
CREATE INDEX billing_fee_invoices_bill_idx ON billing_fee_invoices (billing_invoice_id);
--> statement-breakpoint
REVOKE UPDATE, DELETE ON billing_fee_invoices FROM books_app;
--> statement-breakpoint
ALTER TABLE billing_fee_invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_fee_invoices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY billing_fee_invoices_tenant ON billing_fee_invoices
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
