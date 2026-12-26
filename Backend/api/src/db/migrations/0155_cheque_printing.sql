-- Cheque printing (T-6509): where each thing goes on a bank's cheque, and which cheques were printed.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE cheque_layouts (
  bank_account_id uuid PRIMARY KEY REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  layout jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE cheque_prints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL REFERENCES banking_documents(id) ON DELETE RESTRICT,
  payee text NOT NULL,
  printed_by uuid REFERENCES users(id),
  printed_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX cheque_layouts_company_idx ON cheque_layouts (company_id);
--> statement-breakpoint
CREATE INDEX cheque_prints_document_idx ON cheque_prints (company_id, document_id, printed_at DESC);
--> statement-breakpoint
ALTER TABLE cheque_layouts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cheque_layouts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY cheque_layouts_tenant ON cheque_layouts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON cheque_layouts TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON cheque_layouts FROM books_app;
--> statement-breakpoint
ALTER TABLE cheque_prints ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cheque_prints FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY cheque_prints_tenant ON cheque_prints USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON cheque_prints TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON cheque_prints FROM books_app;
