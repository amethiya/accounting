-- T-6601: item groups and categories, and more details on an item: short name, barcodes, description, maximum stock,
-- a second unit ("1 BOX = 12 PCS") and a free quantity offer ("buy 10, get 1").
-- Never edit this file once it has been applied anywhere.
CREATE TABLE item_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('group', 'category')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  status master_status NOT NULL DEFAULT 'active',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX item_groups_company_name_key ON item_groups (company_id, kind, lower(name));
--> statement-breakpoint
ALTER TABLE item_groups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE item_groups FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY item_groups_tenant ON item_groups USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON item_groups TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON item_groups FROM books_app;
--> statement-breakpoint
ALTER TABLE items
  ADD COLUMN alias text CHECK (alias IS NULL OR length(btrim(alias)) BETWEEN 1 AND 40),
  ADD COLUMN barcode text CHECK (barcode IS NULL OR length(btrim(barcode)) BETWEEN 1 AND 48),
  ADD COLUMN description text CHECK (description IS NULL OR length(description) <= 500),
  ADD COLUMN group_id uuid,
  ADD COLUMN category_id uuid,
  ADD COLUMN max_stock numeric(18,4) NOT NULL DEFAULT 0 CHECK (max_stock >= 0),
  ADD COLUMN alt_unit text CHECK (alt_unit IS NULL OR length(alt_unit) BETWEEN 1 AND 12),
  -- One alt_unit holds this many of unit.
  ADD COLUMN alt_unit_factor numeric(18,6) CHECK (alt_unit_factor IS NULL OR alt_unit_factor > 0),
  ADD COLUMN alt_barcode text CHECK (alt_barcode IS NULL OR length(btrim(alt_barcode)) BETWEEN 1 AND 48),
  ADD COLUMN scheme_buy_quantity numeric(18,4) CHECK (scheme_buy_quantity IS NULL OR scheme_buy_quantity > 0),
  ADD COLUMN scheme_free_quantity numeric(18,4) CHECK (scheme_free_quantity IS NULL OR scheme_free_quantity > 0),
  ADD CONSTRAINT items_group_fk FOREIGN KEY (company_id, group_id) REFERENCES item_groups (company_id, id),
  ADD CONSTRAINT items_category_fk FOREIGN KEY (company_id, category_id) REFERENCES item_groups (company_id, id),
  ADD CONSTRAINT items_alt_unit_pair CHECK ((alt_unit IS NULL) = (alt_unit_factor IS NULL)),
  ADD CONSTRAINT items_alt_unit_other CHECK (alt_unit IS NULL OR alt_unit <> unit),
  ADD CONSTRAINT items_alt_barcode_needs_unit CHECK (alt_barcode IS NULL OR alt_unit IS NOT NULL),
  ADD CONSTRAINT items_scheme_pair CHECK ((scheme_buy_quantity IS NULL) = (scheme_free_quantity IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX items_company_barcode_key ON items (company_id, barcode) WHERE barcode IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX items_company_alt_barcode_key ON items (company_id, alt_barcode) WHERE alt_barcode IS NOT NULL;
--> statement-breakpoint
CREATE INDEX items_company_group_idx ON items (company_id, group_id) WHERE group_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX items_company_category_idx ON items (company_id, category_id) WHERE category_id IS NOT NULL;
