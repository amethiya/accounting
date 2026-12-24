-- 0092_firm_client_fees (T-5802; M18): what an accounting firm charges each client, and which invoice billed which period.
--
--   * firm_fee_settings: the firm's own company, in whose books the invoices are made, and the service they are for.
--   * firm_client_fees: one live fee for each client. Removing is soft.
--   * firm_fee_bills: written once per invoice, never changed. A discarded or voided invoice keeps its row, and the period
--     can then be billed again. The service locks the fees first, so two people cannot bill the same month twice.
--   * Forced RLS: the firm's own session or the platform. The company that makes the invoices may add and read its own bill
--     rows; a client never sees any of this.
--
-- NUMBERING: 0091-0094 are reserved for the accounting firm tools. Reversible: see 0092_firm_client_fees.down.sql.

CREATE TABLE firm_fee_settings (
  ca_firm_id uuid PRIMARY KEY REFERENCES ca_firms(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (ca_firm_id, company_id) REFERENCES ca_firm_clients (ca_firm_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE TABLE firm_client_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  frequency text NOT NULL CHECK (frequency IN ('monthly','quarterly','yearly')),
  -- Months are stored as their first day.
  start_month date NOT NULL CHECK (extract(day FROM start_month) = 1),
  end_month date CHECK (end_month IS NULL OR (extract(day FROM end_month) = 1 AND end_month >= start_month)),
  description text CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 150),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  FOREIGN KEY (ca_firm_id, company_id) REFERENCES ca_firm_clients (ca_firm_id, company_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE UNIQUE INDEX firm_client_fees_live_key ON firm_client_fees (ca_firm_id, company_id) WHERE deleted_at IS NULL;
--> statement-breakpoint

CREATE TABLE firm_fee_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE RESTRICT,
  client_company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  period_from date NOT NULL,
  period_to date NOT NULL CHECK (period_to > period_from),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  -- The firm's own company, and the sales invoice in its books.
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  sales_document_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, sales_document_id) REFERENCES sales_documents (company_id, id)
);
--> statement-breakpoint
CREATE INDEX firm_fee_bills_firm_idx ON firm_fee_bills (ca_firm_id, client_company_id, period_to);
--> statement-breakpoint

REVOKE DELETE ON firm_fee_settings FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON firm_client_fees FROM books_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON firm_fee_bills FROM books_app;
--> statement-breakpoint

ALTER TABLE firm_fee_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_fee_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_fee_settings_firm_only ON firm_fee_settings
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
ALTER TABLE firm_client_fees ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_client_fees FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_client_fees_firm_only ON firm_client_fees
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
ALTER TABLE firm_fee_bills ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_fee_bills FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY firm_fee_bills_firm_or_books ON firm_fee_bills
  USING      (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
