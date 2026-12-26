-- T-6604: how the labels printed by the company's weighing scale are read. An EAN-13 number: prefix, item number, weight or price, check digit.
-- Never edit this file once it has been applied anywhere.
CREATE TABLE barcode_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  scale_enabled boolean NOT NULL DEFAULT false,
  scale_prefix text NOT NULL DEFAULT '21' CHECK (scale_prefix ~ '^2[0-8]?$'),
  item_digits integer NOT NULL DEFAULT 5 CHECK (item_digits BETWEEN 3 AND 7),
  value_digits integer NOT NULL DEFAULT 5 CHECK (value_digits BETWEEN 3 AND 7),
  value_kind text NOT NULL DEFAULT 'weight' CHECK (value_kind IN ('weight', 'price')),
  value_decimals integer NOT NULL DEFAULT 3 CHECK (value_decimals BETWEEN 0 AND 4),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(scale_prefix) + item_digits + value_digits = 12)
);
--> statement-breakpoint
ALTER TABLE barcode_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE barcode_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY barcode_settings_tenant ON barcode_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON barcode_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON barcode_settings FROM books_app;
