-- Foreign currency: dated rates, letters of undertaking, foreign invoices and bills, their payments, and period-end valuations.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE fx_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$' AND currency <> 'INR'),
  on_date date NOT NULL,
  rate numeric(18,6) NOT NULL CHECK (rate > 0),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, currency, on_date),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_rates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_rates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_rates_tenant ON fx_rates USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_rates TO books_app;
--> statement-breakpoint
GRANT DELETE ON fx_rates TO books_app;
--> statement-breakpoint
CREATE TABLE fx_luts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  number text NOT NULL,
  valid_from date NOT NULL,
  valid_to date NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_from <= valid_to),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_luts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_luts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_luts_tenant ON fx_luts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_luts TO books_app;
--> statement-breakpoint
GRANT DELETE ON fx_luts TO books_app;
--> statement-breakpoint
CREATE TABLE fx_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('invoice', 'bill')),
  -- The sales invoice or purchase bill, which holds the rupee values, tax and status.
  sales_document_id uuid,
  purchase_document_id uuid,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$' AND currency <> 'INR'),
  rate numeric(18,6) NOT NULL CHECK (rate > 0),
  foreign_total numeric(18,2) NOT NULL CHECK (foreign_total > 0),
  foreign_tax numeric(18,2) NOT NULL DEFAULT 0 CHECK (foreign_tax >= 0),
  treatment text NOT NULL CHECK (treatment IN ('lut', 'igst', 'reverse_charge', 'none')),
  lut_id uuid,
  country text,
  port_code text,
  shipping_bill_number text,
  shipping_bill_date date,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, sales_document_id),
  UNIQUE (company_id, purchase_document_id),
  CHECK (CASE kind WHEN 'invoice' THEN sales_document_id IS NOT NULL AND purchase_document_id IS NULL AND treatment IN ('lut', 'igst')
                   ELSE purchase_document_id IS NOT NULL AND sales_document_id IS NULL AND treatment IN ('reverse_charge', 'none') END),
  CHECK ((treatment = 'lut') = (lut_id IS NOT NULL)),
  FOREIGN KEY (company_id, sales_document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, purchase_document_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, lut_id) REFERENCES fx_luts (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_documents_tenant ON fx_documents USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_documents TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fx_documents FROM books_app;
--> statement-breakpoint
CREATE INDEX fx_documents_created_idx ON fx_documents (company_id, created_at);
--> statement-breakpoint
CREATE TABLE fx_document_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  fx_document_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  description text,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  rate numeric(18,4) NOT NULL CHECK (rate > 0),
  discount_percent numeric(7,4) CHECK (discount_percent BETWEEN 0 AND 100),
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  UNIQUE (company_id, fx_document_id, line_no),
  FOREIGN KEY (company_id, fx_document_id) REFERENCES fx_documents (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_document_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_document_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_document_lines_tenant ON fx_document_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_document_lines TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fx_document_lines FROM books_app;
--> statement-breakpoint
CREATE TABLE fx_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  fx_document_id uuid NOT NULL,
  paid_on date NOT NULL,
  foreign_amount numeric(18,2) NOT NULL CHECK (foreign_amount > 0),
  rate numeric(18,6) NOT NULL CHECK (rate > 0),
  inr_amount numeric(18,2) NOT NULL CHECK (inr_amount > 0),
  booked_amount numeric(18,2) NOT NULL CHECK (booked_amount > 0),
  bank_charges numeric(18,2) NOT NULL DEFAULT 0 CHECK (bank_charges >= 0),
  -- Above zero is a gain.
  gain numeric(18,2) NOT NULL,
  ledger_id uuid NOT NULL,
  reference text,
  voucher_id uuid,
  undone_at timestamptz,
  undo_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, fx_document_id) REFERENCES fx_documents (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_settlements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_settlements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_settlements_tenant ON fx_settlements USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_settlements TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fx_settlements FROM books_app;
--> statement-breakpoint
CREATE INDEX fx_settlements_document_idx ON fx_settlements (company_id, fx_document_id);
--> statement-breakpoint
CREATE INDEX fx_settlements_day_idx ON fx_settlements (company_id, paid_on);
--> statement-breakpoint
CREATE TABLE fx_revaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  as_of date NOT NULL,
  gain numeric(18,2) NOT NULL,
  voucher_id uuid,
  reversal_voucher_id uuid,
  undone_at timestamptz,
  undo_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, reversal_voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_revaluations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_revaluations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_revaluations_tenant ON fx_revaluations USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_revaluations TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fx_revaluations FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX fx_revaluations_day_uq ON fx_revaluations (company_id, as_of) WHERE undone_at IS NULL;
--> statement-breakpoint
CREATE TABLE fx_revaluation_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  revaluation_id uuid NOT NULL,
  fx_document_id uuid NOT NULL,
  foreign_open numeric(18,2) NOT NULL,
  booked_inr numeric(18,2) NOT NULL,
  rate numeric(18,6) NOT NULL CHECK (rate > 0),
  revalued_inr numeric(18,2) NOT NULL,
  gain numeric(18,2) NOT NULL,
  FOREIGN KEY (company_id, revaluation_id) REFERENCES fx_revaluations (company_id, id),
  FOREIGN KEY (company_id, fx_document_id) REFERENCES fx_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fx_revaluation_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fx_revaluation_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fx_revaluation_lines_tenant ON fx_revaluation_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fx_revaluation_lines TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fx_revaluation_lines FROM books_app;
--> statement-breakpoint
CREATE INDEX fx_revaluation_lines_run_idx ON fx_revaluation_lines (company_id, revaluation_id);
