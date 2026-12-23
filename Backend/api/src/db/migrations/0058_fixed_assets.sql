-- Fixed assets: categories, the asset register, depreciation runs, disposals and income-tax block openings.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE module_counters (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  prefix text NOT NULL,
  last_value integer NOT NULL,
  PRIMARY KEY (company_id, prefix)
);
--> statement-breakpoint
ALTER TABLE module_counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE module_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY module_counters_tenant ON module_counters USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON module_counters TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON module_counters FROM books_app;
--> statement-breakpoint
CREATE TABLE asset_category_templates (
  key text NOT NULL,
  effective_from date NOT NULL,
  name_en text NOT NULL,
  name_hi text NOT NULL,
  life_years numeric(5,2) NOT NULL,
  residual_percent numeric(7,4) NOT NULL,
  tax_rate numeric(7,4) NOT NULL,
  sort_order integer NOT NULL,
  PRIMARY KEY (key, effective_from)
);
--> statement-breakpoint
COMMENT ON TABLE asset_category_templates IS 'Starting points: Companies Act 2013 Schedule II lives and residual value, and Income-tax Act 2025 block rates. A change in law is a new dated row.';
--> statement-breakpoint
ALTER TABLE asset_category_templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY asset_category_templates_read ON asset_category_templates FOR SELECT USING (true);
--> statement-breakpoint
GRANT SELECT ON asset_category_templates TO books_app;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON asset_category_templates FROM books_app;
--> statement-breakpoint
INSERT INTO asset_category_templates (key, effective_from, name_en, name_hi, life_years, residual_percent, tax_rate, sort_order) VALUES
  ('building_rcc', '2026-04-01', 'Building (RCC, not a factory)', 'इमारत (RCC, फ़ैक्ट्री नहीं)', 60, 5, 10, 1),
  ('building_factory', '2026-04-01', 'Factory building', 'फ़ैक्ट्री इमारत', 30, 5, 10, 2),
  ('plant', '2026-04-01', 'Plant and machinery', 'प्लांट और मशीनरी', 15, 5, 15, 3),
  ('furniture', '2026-04-01', 'Furniture and fittings', 'फ़र्नीचर और फ़िटिंग', 10, 5, 10, 4),
  ('motor_car', '2026-04-01', 'Motor car', 'मोटर कार', 8, 5, 15, 5),
  ('motor_cycle', '2026-04-01', 'Motorcycle or scooter', 'मोटरसाइकिल या स्कूटर', 10, 5, 15, 6),
  ('office_equipment', '2026-04-01', 'Office equipment', 'ऑफ़िस उपकरण', 5, 5, 15, 7),
  ('computer', '2026-04-01', 'Computers and laptops', 'कंप्यूटर और लैपटॉप', 3, 5, 40, 8),
  ('server', '2026-04-01', 'Servers and networks', 'सर्वर और नेटवर्क', 6, 5, 40, 9),
  ('electrical', '2026-04-01', 'Electrical fittings', 'बिजली की फ़िटिंग', 10, 5, 10, 10);
--> statement-breakpoint
CREATE TABLE asset_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  method text NOT NULL CHECK (method IN ('slm', 'wdv')),
  life_years numeric(5,2) NOT NULL CHECK (life_years > 0),
  residual_percent numeric(7,4) NOT NULL CHECK (residual_percent BETWEEN 0 AND 100),
  wdv_rate numeric(7,4) CHECK (wdv_rate BETWEEN 0 AND 100),
  tax_rate numeric(7,4) CHECK (tax_rate BETWEEN 0 AND 100),
  asset_ledger_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, asset_ledger_id) REFERENCES ledgers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE asset_categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE asset_categories FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY asset_categories_tenant ON asset_categories USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON asset_categories TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON asset_categories FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX asset_categories_name_uq ON asset_categories (company_id, lower(name));
--> statement-breakpoint
CREATE TABLE depreciation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  to_date date NOT NULL,
  total numeric(18,2) NOT NULL CHECK (total > 0),
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'voided')),
  voucher_id uuid,
  void_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE depreciation_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE depreciation_runs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY depreciation_runs_tenant ON depreciation_runs USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON depreciation_runs TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON depreciation_runs FROM books_app;
--> statement-breakpoint
CREATE TABLE fixed_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  category_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disposed')),
  purchase_date date NOT NULL,
  put_to_use_date date NOT NULL,
  cost numeric(18,2) NOT NULL CHECK (cost > 0),
  residual_value numeric(18,2) NOT NULL DEFAULT 0 CHECK (residual_value >= 0),
  method text NOT NULL CHECK (method IN ('slm', 'wdv')),
  life_years numeric(5,2) NOT NULL CHECK (life_years > 0),
  wdv_rate numeric(7,4) CHECK (wdv_rate BETWEEN 0 AND 100),
  opening_accumulated numeric(18,2) NOT NULL DEFAULT 0 CHECK (opening_accumulated >= 0),
  opening_as_of date,
  supplier_id uuid,
  location text,
  serial_number text,
  notes text,
  disposed_on date,
  sale_amount numeric(18,2) CHECK (sale_amount >= 0),
  gain_or_loss numeric(18,2),
  disposal_reason text,
  disposal_voucher_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  CHECK (put_to_use_date >= purchase_date),
  CHECK (opening_accumulated + residual_value <= cost),
  CHECK ((status = 'disposed') = (disposed_on IS NOT NULL)),
  FOREIGN KEY (company_id, category_id) REFERENCES asset_categories (company_id, id),
  FOREIGN KEY (company_id, supplier_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, disposal_voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE fixed_assets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fixed_assets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fixed_assets_tenant ON fixed_assets USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fixed_assets TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON fixed_assets FROM books_app;
--> statement-breakpoint
CREATE INDEX fixed_assets_status_idx ON fixed_assets (company_id, status, category_id);
--> statement-breakpoint
CREATE TABLE depreciation_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL,
  run_id uuid,
  on_disposal boolean NOT NULL DEFAULT false,
  from_date date NOT NULL,
  to_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  book_value_after numeric(18,2) NOT NULL CHECK (book_value_after >= 0),
  voided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date),
  CHECK (on_disposal = (run_id IS NULL)),
  FOREIGN KEY (company_id, asset_id) REFERENCES fixed_assets (company_id, id),
  FOREIGN KEY (company_id, run_id) REFERENCES depreciation_runs (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE depreciation_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE depreciation_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY depreciation_entries_tenant ON depreciation_entries USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON depreciation_entries TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON depreciation_entries FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX depreciation_entries_once_uq ON depreciation_entries (company_id, asset_id, from_date) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE TABLE asset_tax_openings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  fy_start date NOT NULL,
  rate numeric(7,4) NOT NULL CHECK (rate BETWEEN 0 AND 100),
  opening numeric(18,2) NOT NULL CHECK (opening >= 0),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, fy_start, rate),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE asset_tax_openings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE asset_tax_openings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY asset_tax_openings_tenant ON asset_tax_openings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON asset_tax_openings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON asset_tax_openings FROM books_app;
