-- T-6606: a stock value method for one item, from a financial year on. No row, or a row with no method, means the company's method.
-- Never edit this file once it has been applied anywhere.
CREATE TABLE item_valuation_methods (
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  financial_year_id uuid NOT NULL,
  method valuation_method,
  set_by uuid NOT NULL REFERENCES users(id),
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, item_id, financial_year_id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id)
);
--> statement-breakpoint
ALTER TABLE item_valuation_methods ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE item_valuation_methods FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY item_valuation_methods_tenant ON item_valuation_methods USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON item_valuation_methods TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON item_valuation_methods FROM books_app;
