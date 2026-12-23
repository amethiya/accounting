-- Micro and small suppliers: what a supplier said about its size, and the day a bill's goods or services were accepted.
-- Which bills are late is worked out when asked for, never stored.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE supplier_msme (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  party_id uuid NOT NULL,
  size text NOT NULL CHECK (size IN ('micro', 'small', 'medium', 'none')),
  udyam_number text CHECK (udyam_number ~ '^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$'),
  is_trader boolean NOT NULL DEFAULT false,
  agreed_days integer CHECK (agreed_days BETWEEN 1 AND 365),
  checked_on date,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, party_id),
  CHECK (size NOT IN ('micro', 'small') OR udyam_number IS NOT NULL),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id)
);
--> statement-breakpoint
ALTER TABLE supplier_msme ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE supplier_msme FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY supplier_msme_tenant ON supplier_msme USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON supplier_msme TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON supplier_msme FROM books_app;
--> statement-breakpoint
CREATE TABLE small_supplier_bill_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  target_type text NOT NULL CHECK (target_type IN ('purchase_bill', 'expense')),
  target_id uuid NOT NULL,
  accepted_on date,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, target_type, target_id)
);
--> statement-breakpoint
ALTER TABLE small_supplier_bill_dates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE small_supplier_bill_dates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY small_supplier_bill_dates_tenant ON small_supplier_bill_dates USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON small_supplier_bill_dates TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON small_supplier_bill_dates FROM books_app;
