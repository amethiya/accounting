-- Market yard: the charges, goods that came in, auction sales, and the bills to buyers and sellers.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE yard_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  side text NOT NULL CHECK (side IN ('buyer', 'seller')),
  basis text NOT NULL CHECK (basis IN ('percent', 'per_bag', 'per_quintal', 'fixed')),
  rate numeric(18,4) NOT NULL CHECK (rate > 0),
  treatment text NOT NULL CHECK (treatment IN ('income', 'payable')),
  ledger_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (basis <> 'percent' OR rate <= 100),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE yard_charges ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE yard_charges FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY yard_charges_tenant ON yard_charges USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON yard_charges TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON yard_charges FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX yard_charges_name_uq ON yard_charges (company_id, side, lower(name));
--> statement-breakpoint
CREATE TABLE yard_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  date date NOT NULL,
  seller_id uuid NOT NULL,
  item_id uuid NOT NULL,
  bags integer NOT NULL CHECK (bags >= 0),
  weight numeric(18,4) NOT NULL DEFAULT 0 CHECK (weight >= 0),
  vehicle text,
  note text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text,
  UNIQUE (company_id, code),
  CHECK (bags > 0 OR weight > 0),
  FOREIGN KEY (company_id, seller_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE yard_lots ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE yard_lots FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY yard_lots_tenant ON yard_lots USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON yard_lots TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON yard_lots FROM books_app;
--> statement-breakpoint
CREATE INDEX yard_lots_date_idx ON yard_lots (company_id, date DESC);
--> statement-breakpoint
CREATE TABLE yard_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  side text NOT NULL CHECK (side IN ('buyer', 'seller')),
  party_id uuid NOT NULL,
  date date NOT NULL,
  bags integer NOT NULL CHECK (bags >= 0),
  weight numeric(18,4) NOT NULL CHECK (weight > 0),
  goods numeric(18,2) NOT NULL CHECK (goods > 0),
  charges_total numeric(18,2) NOT NULL CHECK (charges_total >= 0),
  total numeric(18,2) NOT NULL CHECK (total >= 0),
  voucher_id uuid,
  note text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text,
  UNIQUE (company_id, code),
  CHECK (total = CASE side WHEN 'buyer' THEN goods + charges_total ELSE goods - charges_total END),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE yard_bills ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE yard_bills FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY yard_bills_tenant ON yard_bills USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON yard_bills TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON yard_bills FROM books_app;
--> statement-breakpoint
CREATE INDEX yard_bills_date_idx ON yard_bills (company_id, date DESC);
--> statement-breakpoint
CREATE TABLE yard_bill_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  bill_id uuid NOT NULL,
  line_no integer NOT NULL,
  charge_id uuid NOT NULL,
  name text NOT NULL,
  basis text NOT NULL CHECK (basis IN ('percent', 'per_bag', 'per_quintal', 'fixed')),
  rate numeric(18,4) NOT NULL CHECK (rate > 0),
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  treatment text NOT NULL CHECK (treatment IN ('income', 'payable')),
  ledger_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, bill_id, line_no),
  FOREIGN KEY (company_id, bill_id) REFERENCES yard_bills (company_id, id),
  FOREIGN KEY (company_id, charge_id) REFERENCES yard_charges (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE yard_bill_charges ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE yard_bill_charges FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY yard_bill_charges_tenant ON yard_bill_charges USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON yard_bill_charges TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON yard_bill_charges FROM books_app;
--> statement-breakpoint
CREATE TABLE yard_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  lot_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  date date NOT NULL,
  bags integer NOT NULL CHECK (bags >= 0),
  weight numeric(18,4) NOT NULL CHECK (weight > 0),
  rate numeric(18,4) NOT NULL CHECK (rate > 0),
  rate_per_kg integer NOT NULL CHECK (rate_per_kg > 0),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  buyer_bill_id uuid,
  seller_bill_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text,
  FOREIGN KEY (company_id, lot_id) REFERENCES yard_lots (company_id, id),
  FOREIGN KEY (company_id, buyer_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, buyer_bill_id) REFERENCES yard_bills (company_id, id),
  FOREIGN KEY (company_id, seller_bill_id) REFERENCES yard_bills (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE yard_sales ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE yard_sales FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY yard_sales_tenant ON yard_sales USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON yard_sales TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON yard_sales FROM books_app;
--> statement-breakpoint
CREATE INDEX yard_sales_lot_idx ON yard_sales (company_id, lot_id) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX yard_sales_date_idx ON yard_sales (company_id, date) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX yard_sales_buyer_bill_idx ON yard_sales (company_id, buyer_bill_id);
--> statement-breakpoint
CREATE INDEX yard_sales_seller_bill_idx ON yard_sales (company_id, seller_bill_id);
