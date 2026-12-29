-- T-7101, T-7102, T-7103: e-invoices, and the connection to the approved GST company that passes e-invoices and e-way
-- bills to the government.
--   * gst_connection: one row for the platform, with the provider's key (encrypted, never sent to a browser). Platform only.
--   * gst_connection_companies: a company's yes to sending its documents through it. No row = no.
--   * einvoices: one live row per invoice or credit note. `is_practice` marks a number that means nothing to the government.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE gst_connection (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_on boolean NOT NULL DEFAULT false,
  provider text NOT NULL DEFAULT 'sample' CHECK (provider IN ('sample', 'cleartax')),
  base_url text,
  is_live boolean NOT NULL DEFAULT false,
  key_encrypted text,
  key_ending text,
  tested_at timestamptz,
  test_ok boolean,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((provider = 'sample') = (base_url IS NULL)),
  CHECK (provider <> 'sample' OR NOT is_live),
  CHECK (NOT is_on OR provider = 'sample' OR key_encrypted IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO gst_connection DEFAULT VALUES;
--> statement-breakpoint
ALTER TABLE gst_connection ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_connection FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_connection_platform ON gst_connection USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
GRANT SELECT, UPDATE ON gst_connection TO books_app;
--> statement-breakpoint
REVOKE INSERT, DELETE, TRUNCATE ON gst_connection FROM books_app;
--> statement-breakpoint
CREATE TABLE gst_connection_companies (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  is_on boolean NOT NULL,
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE einvoice_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  is_on boolean NOT NULL,
  from_date date,
  time_limit boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_on OR from_date IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE einvoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL REFERENCES sales_documents(id) ON DELETE RESTRICT,
  -- What the document itself does not say. Null = nothing was changed, so the customer's own record is used.
  supply text NOT NULL DEFAULT 'regular' CHECK (supply IN ('regular', 'sez', 'deemed_export')),
  buyer_address text,
  buyer_place text,
  buyer_pincode text CHECK (buyer_pincode ~ '^[1-9][0-9]{5}$'),
  ship_place text,
  ship_pincode text CHECK (ship_pincode ~ '^[1-9][0-9]{5}$'),
  country_code char(2) CHECK (country_code ~ '^[A-Z]{2}$'),
  port_code text,
  shipping_bill_number text,
  shipping_bill_date date,
  file_made_at timestamptz,
  irn text,
  ack_number text,
  ack_at timestamptz,
  signed_qr text,
  source text CHECK (source IN ('typed', 'direct')),
  is_practice boolean NOT NULL DEFAULT false,
  cancelled_at timestamptz,
  cancel_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((irn IS NULL) = (ack_number IS NULL) AND (irn IS NULL) = (ack_at IS NULL) AND (irn IS NULL) = (source IS NULL)),
  CHECK (is_practice OR irn IS NULL OR irn ~ '^[0-9a-f]{64}$'),
  -- A practice number is simply taken off. A cancelled real one stays: the government never takes that document again.
  CHECK (cancelled_at IS NULL OR (irn IS NOT NULL AND NOT is_practice)),
  UNIQUE (company_id, document_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX einvoices_irn_uq ON einvoices (company_id, irn) WHERE irn IS NOT NULL AND NOT is_practice;
--> statement-breakpoint
ALTER TABLE gst_connection_companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_connection_companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_connection_companies_tenant ON gst_connection_companies USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON gst_connection_companies TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON gst_connection_companies FROM books_app;
--> statement-breakpoint
ALTER TABLE einvoice_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE einvoice_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY einvoice_settings_tenant ON einvoice_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON einvoice_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON einvoice_settings FROM books_app;
--> statement-breakpoint
ALTER TABLE einvoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE einvoices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY einvoices_tenant ON einvoices USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON einvoices TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON einvoices FROM books_app;
--> statement-breakpoint
ALTER TABLE eway_bills
  ADD COLUMN source text NOT NULL DEFAULT 'typed' CHECK (source IN ('typed', 'direct')),
  ADD COLUMN is_practice boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT eway_bills_number_check,
  ADD CONSTRAINT eway_bills_number_check CHECK (number IS NULL OR is_practice OR number ~ '^[0-9]{12}$');
--> statement-breakpoint
-- The limits join the platform's GST rules on a server that already has them; a new server gets them from the seed.
INSERT INTO gst_rules (key, effective_from, value, note, created_by)
SELECT v.key, v.effective_from::date, v.value, v.note, r.created_by
  FROM (VALUES
    ('einvoice_turnover_limit', '2023-08-01', '50000000.00', 'E-invoices for yearly turnover above Rs 5 crore in any year from 2017-18 (notification 10/2023-Central Tax).'),
    ('einvoice_late_turnover', '2023-11-01', '1000000000.00', 'Turnover from which e-invoices must be made within the time limit: Rs 100 crore.'),
    ('einvoice_late_turnover', '2025-04-01', '100000000.00', 'Turnover from which e-invoices must be made within the time limit: Rs 10 crore.'),
    ('einvoice_late_days', '2023-11-01', '30', 'Days from the document date to make an e-invoice, for the larger businesses.'),
    ('einvoice_cancel_hours', '2020-10-01', '24', 'Hours in which the government site cancels an e-invoice.')
  ) AS v (key, effective_from, value, note), (SELECT created_by FROM gst_rules ORDER BY created_at LIMIT 1) r
ON CONFLICT (key, effective_from) DO NOTHING;
