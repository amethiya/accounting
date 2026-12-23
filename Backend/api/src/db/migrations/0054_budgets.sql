-- M21 — cost centres and budgets.
-- A cost centre is a tag on a posted line (voucher_lines.cost_centre_id has been there since 0011). A budget holds
-- twelve monthly amounts per income or expense ledger for one financial year, for the whole company or one cost centre.
-- Budgets are plans, not financial records: they never touch the books and may be deleted.
--
-- Reversible: see 0054_budgets.down.sql.

CREATE TABLE cost_centres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  status master_status NOT NULL DEFAULT 'active',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  code text CHECK (char_length(code) BETWEEN 1 AND 20),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX cost_centres_company_name_key ON cost_centres (company_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX cost_centres_company_code_key ON cost_centres (company_id, lower(code)) WHERE code IS NOT NULL;
--> statement-breakpoint

-- NOT VALID: the API accepted any id here before the master existed. New lines are checked, old ones are left alone.
ALTER TABLE voucher_lines
  ADD CONSTRAINT voucher_lines_cost_centre_fk FOREIGN KEY (company_id, cost_centre_id) REFERENCES cost_centres (company_id, id) NOT VALID;
--> statement-breakpoint
CREATE INDEX voucher_lines_cost_centre_idx ON voucher_lines (company_id, cost_centre_id) WHERE cost_centre_id IS NOT NULL;
--> statement-breakpoint

ALTER TABLE expenses
  ADD COLUMN cost_centre_id uuid,
  ADD CONSTRAINT expenses_cost_centre_fk FOREIGN KEY (company_id, cost_centre_id) REFERENCES cost_centres (company_id, id);
--> statement-breakpoint

CREATE TABLE budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  year_start date NOT NULL CHECK (extract(day FROM year_start) = 1),
  cost_centre_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, cost_centre_id) REFERENCES cost_centres (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX budgets_year_name_key ON budgets (company_id, year_start, lower(name));
--> statement-breakpoint

CREATE TABLE budget_lines (
  company_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  ledger_id uuid NOT NULL REFERENCES ledgers(id) ON DELETE RESTRICT,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (budget_id, ledger_id, month),
  FOREIGN KEY (company_id, budget_id) REFERENCES budgets (company_id, id) ON DELETE CASCADE
);
--> statement-breakpoint

ALTER TABLE cost_centres ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cost_centres FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY cost_centres_all ON cost_centres
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE budgets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY budgets_all ON budgets
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE budget_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE budget_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY budget_lines_all ON budget_lines
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
