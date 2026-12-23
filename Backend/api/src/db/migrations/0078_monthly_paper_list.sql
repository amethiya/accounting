-- 0078_monthly_paper_list: what each customer must send every month, and how far they are.
--
--   * firm_paper_lists: the firm's usual list (which papers, by which day of the next month). It applies to every customer
--     of the firm that has no list of its own. No row, or enabled = false: nothing is asked.
--   * company_paper_lists: one customer that differs: their own list, or none at all. No row: the firm's list.
--   * paper_months: what was said about one kind of paper in one month: all sent, nothing this month, or asked for again.
--     No row: nothing said yet. The papers themselves stay in customer_uploads.
--> statement-breakpoint
CREATE TABLE firm_paper_lists (
  ca_firm_id uuid PRIMARY KEY REFERENCES ca_firms(id) ON DELETE RESTRICT,
  enabled boolean NOT NULL DEFAULT false,
  kinds text[] NOT NULL CHECK (cardinality(kinds) BETWEEN 1 AND 4 AND kinds <@ ARRAY['sales_bill', 'purchase_bill', 'expense', 'bank_statement']),
  due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 28),
  start_month char(7) NOT NULL CHECK (start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
REVOKE DELETE ON firm_paper_lists FROM books_app;
--> statement-breakpoint
ALTER TABLE firm_paper_lists ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE firm_paper_lists FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- A customer reads the list of the firm that looks after it.
CREATE POLICY firm_paper_lists_select ON firm_paper_lists FOR SELECT
  USING (
    app_is_platform_scope() OR ca_firm_id = app_current_ca_firm()
    OR EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.company_id = app_current_company() AND e.ca_firm_id = firm_paper_lists.ca_firm_id AND e.status = 'active')
  );
--> statement-breakpoint
CREATE POLICY firm_paper_lists_insert ON firm_paper_lists FOR INSERT WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint
CREATE POLICY firm_paper_lists_update ON firm_paper_lists FOR UPDATE
  USING (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm()) WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
--> statement-breakpoint

CREATE TABLE company_paper_lists (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  -- 'firm' = back on the firm's list (kept as a row, because rows are never deleted).
  mode text NOT NULL CHECK (mode IN ('firm', 'own', 'off')),
  kinds text[] CHECK (cardinality(kinds) BETWEEN 1 AND 4 AND kinds <@ ARRAY['sales_bill', 'purchase_bill', 'expense', 'bank_statement']),
  due_day integer CHECK (due_day BETWEEN 1 AND 28),
  start_month char(7) CHECK (start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (mode <> 'own' OR (kinds IS NOT NULL AND due_day IS NOT NULL AND start_month IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE paper_months (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  period char(7) NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  kind text NOT NULL CHECK (kind IN ('sales_bill', 'purchase_bill', 'expense', 'bank_statement')),
  -- all: everything was sent. none: there is nothing this month. again: the accountant says something is missing.
  -- open: the person took back what they said.
  state text NOT NULL CHECK (state IN ('all', 'none', 'again', 'open')),
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 300),
  marked_by uuid NOT NULL REFERENCES users(id),
  marked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, period, kind),
  CHECK (state <> 'again' OR note IS NOT NULL)
);
--> statement-breakpoint
REVOKE DELETE ON company_paper_lists FROM books_app;
--> statement-breakpoint
ALTER TABLE company_paper_lists ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_paper_lists FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_paper_lists_select ON company_paper_lists FOR SELECT USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY company_paper_lists_firm_select ON company_paper_lists FOR SELECT
  USING (app_current_ca_firm() IS NOT NULL AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = company_paper_lists.company_id AND e.status = 'active'));
--> statement-breakpoint
CREATE POLICY company_paper_lists_insert ON company_paper_lists FOR INSERT WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY company_paper_lists_update ON company_paper_lists FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
REVOKE DELETE ON paper_months FROM books_app;
--> statement-breakpoint
ALTER TABLE paper_months ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE paper_months FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY paper_months_select ON paper_months FOR SELECT USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY paper_months_firm_select ON paper_months FOR SELECT
  USING (app_current_ca_firm() IS NOT NULL AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = app_current_ca_firm() AND e.company_id = paper_months.company_id AND e.status = 'active'));
--> statement-breakpoint
CREATE POLICY paper_months_insert ON paper_months FOR INSERT WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY paper_months_update ON paper_months FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE INDEX customer_uploads_month_idx ON customer_uploads (company_id, period, kind) WHERE deleted_at IS NULL;
