-- T-6704: GST on money received before the invoice (services). One row per advance, and one per invoice that uses part of it.
-- The amounts are fixed when saved: they are what GSTR-1 table 11 and GSTR-3B report. A mistake is cancelled, never deleted.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE gst_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  receipt_voucher_id uuid NOT NULL REFERENCES vouchers(id) ON DELETE RESTRICT,
  receipt_number text,
  date date NOT NULL,
  party_id uuid NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
  party_name text NOT NULL,
  place_of_supply char(2) NOT NULL,
  regime text NOT NULL CHECK (regime IN ('intra', 'inter')),
  tax_rate_id uuid NOT NULL REFERENCES tax_rates(id) ON DELETE RESTRICT,
  tax_rate numeric(7,4) NOT NULL CHECK (tax_rate > 0),
  gross numeric(18,2) NOT NULL CHECK (gross > 0),
  taxable numeric(18,2) NOT NULL CHECK (taxable > 0),
  igst numeric(18,2) NOT NULL,
  cgst numeric(18,2) NOT NULL,
  sgst numeric(18,2) NOT NULL,
  cess numeric(18,2) NOT NULL,
  note text,
  voucher_id uuid REFERENCES vouchers(id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  cancel_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX gst_advances_company_date_ix ON gst_advances (company_id, date) WHERE cancelled_at IS NULL;
--> statement-breakpoint
CREATE INDEX gst_advances_receipt_ix ON gst_advances (company_id, receipt_voucher_id);
--> statement-breakpoint
CREATE TABLE gst_advance_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  advance_id uuid NOT NULL REFERENCES gst_advances(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES sales_documents(id) ON DELETE RESTRICT,
  invoice_number text,
  date date NOT NULL,
  gross numeric(18,2) NOT NULL CHECK (gross > 0),
  taxable numeric(18,2) NOT NULL,
  igst numeric(18,2) NOT NULL,
  cgst numeric(18,2) NOT NULL,
  sgst numeric(18,2) NOT NULL,
  cess numeric(18,2) NOT NULL,
  voucher_id uuid REFERENCES vouchers(id) ON DELETE RESTRICT,
  undone_at timestamptz,
  undo_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX gst_advance_uses_advance_ix ON gst_advance_uses (company_id, advance_id) WHERE undone_at IS NULL;
--> statement-breakpoint
CREATE INDEX gst_advance_uses_invoice_ix ON gst_advance_uses (company_id, invoice_id) WHERE undone_at IS NULL;
--> statement-breakpoint
ALTER TABLE gst_advances ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_advances FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_advances_tenant ON gst_advances USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON gst_advances TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON gst_advances FROM books_app;
--> statement-breakpoint
ALTER TABLE gst_advance_uses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_advance_uses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_advance_uses_tenant ON gst_advance_uses USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON gst_advance_uses TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON gst_advance_uses FROM books_app;
