-- Payroll: the dated legal rates, employees, their pay, monthly runs, payslips and what has been paid out.
-- Never edit this file once it has been applied anywhere.

-- What the law fixes, by the day it starts to apply. Shared by every company; changed only by a later migration.
CREATE TABLE payroll_rates (
  effective_from date PRIMARY KEY,
  pf_ceiling numeric(18,2) NOT NULL,
  pf_employee_rate numeric(7,4) NOT NULL,
  pf_employer_rate numeric(7,4) NOT NULL,
  pension_rate numeric(7,4) NOT NULL,
  pf_insurance_rate numeric(7,4) NOT NULL,
  pf_admin_rate numeric(7,4) NOT NULL,
  pf_admin_minimum numeric(18,2) NOT NULL,
  esi_ceiling numeric(18,2) NOT NULL,
  esi_employee_rate numeric(7,4) NOT NULL,
  esi_employer_rate numeric(7,4) NOT NULL,
  esi_exempt_daily_wage numeric(18,2) NOT NULL
);
--> statement-breakpoint
INSERT INTO payroll_rates VALUES
  ('2019-07-01', 15000, 12, 12, 8.33, 0.5, 0.5, 500, 21000, 0.75, 3.25, 176),
  ('2026-09-17', 25000, 12, 12, 8.33, 0.5, 0.5, 500, 21000, 0.75, 3.25, 176);
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON payroll_rates FROM books_app;
--> statement-breakpoint
GRANT SELECT ON payroll_rates TO books_app;
--> statement-breakpoint
ALTER TABLE payroll_rates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payroll_rates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY payroll_rates_read ON payroll_rates FOR SELECT USING (true);
--> statement-breakpoint
CREATE TABLE payroll_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  wage_rule text NOT NULL DEFAULT 'labour_code' CHECK (wage_rule IN ('labour_code', 'basic_only')),
  pf_number text,
  esi_number text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE payroll_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payroll_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY payroll_settings_tenant ON payroll_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON payroll_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON payroll_settings FROM books_app;
--> statement-breakpoint
CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  designation text,
  department text,
  phone text,
  email text,
  joined_on date NOT NULL,
  left_on date CHECK (left_on >= joined_on),
  pan text,
  uan text,
  esi_number text,
  bank_account text,
  ifsc text,
  pf_on boolean NOT NULL DEFAULT false,
  pf_full_pay boolean NOT NULL DEFAULT false,
  pension_on boolean NOT NULL DEFAULT true,
  esi_on boolean NOT NULL DEFAULT false,
  professional_tax numeric(18,2) NOT NULL DEFAULT 0 CHECK (professional_tax >= 0),
  income_tax numeric(18,2) NOT NULL DEFAULT 0 CHECK (income_tax >= 0),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE employees FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY employees_tenant ON employees USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON employees TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON employees FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX employees_code_uq ON employees (company_id, lower(code));
--> statement-breakpoint
CREATE TABLE employee_salaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  employee_id uuid NOT NULL,
  effective_from date NOT NULL,
  basic numeric(18,2) NOT NULL CHECK (basic >= 0),
  hra numeric(18,2) NOT NULL CHECK (hra >= 0),
  conveyance numeric(18,2) NOT NULL CHECK (conveyance >= 0),
  special numeric(18,2) NOT NULL CHECK (special >= 0),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, employee_id, effective_from),
  FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE employee_salaries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE employee_salaries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY employee_salaries_tenant ON employee_salaries USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON employee_salaries TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON employee_salaries FROM books_app;
--> statement-breakpoint
CREATE TABLE payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'cancelled')),
  pf_admin numeric(18,2) NOT NULL DEFAULT 0,
  voucher_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payroll_runs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY payroll_runs_tenant ON payroll_runs USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON payroll_runs TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON payroll_runs FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX payroll_runs_month_uq ON payroll_runs (company_id, month) WHERE status <> 'cancelled';
--> statement-breakpoint
CREATE TABLE payroll_slips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  run_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  employed_days numeric(5,1) NOT NULL,
  unpaid_days numeric(5,1) NOT NULL DEFAULT 0,
  extra_note text,
  deduction_note text,
  basic numeric(18,2) NOT NULL DEFAULT 0,
  hra numeric(18,2) NOT NULL DEFAULT 0,
  conveyance numeric(18,2) NOT NULL DEFAULT 0,
  special numeric(18,2) NOT NULL DEFAULT 0,
  extra_pay numeric(18,2) NOT NULL DEFAULT 0,
  gross numeric(18,2) NOT NULL DEFAULT 0,
  pf_wages numeric(18,2) NOT NULL DEFAULT 0,
  pf_employee numeric(18,2) NOT NULL DEFAULT 0,
  pension numeric(18,2) NOT NULL DEFAULT 0,
  pf_employer numeric(18,2) NOT NULL DEFAULT 0,
  pf_insurance numeric(18,2) NOT NULL DEFAULT 0,
  esi_wages numeric(18,2) NOT NULL DEFAULT 0,
  esi_employee numeric(18,2) NOT NULL DEFAULT 0,
  esi_employer numeric(18,2) NOT NULL DEFAULT 0,
  professional_tax numeric(18,2) NOT NULL DEFAULT 0,
  income_tax numeric(18,2) NOT NULL DEFAULT 0,
  other_deduction numeric(18,2) NOT NULL DEFAULT 0,
  net numeric(18,2) NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, run_id, employee_id),
  FOREIGN KEY (company_id, run_id) REFERENCES payroll_runs (company_id, id),
  FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE payroll_slips ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payroll_slips FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY payroll_slips_tenant ON payroll_slips USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON payroll_slips TO books_app;
--> statement-breakpoint
GRANT DELETE ON payroll_slips TO books_app;
--> statement-breakpoint
CREATE INDEX payroll_slips_employee_idx ON payroll_slips (company_id, employee_id);
--> statement-breakpoint
CREATE TABLE payroll_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  run_id uuid NOT NULL,
  what text NOT NULL CHECK (what IN ('salary', 'pf', 'esi', 'professional_tax', 'income_tax')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL,
  reference text,
  voucher_id uuid,
  undone_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, run_id) REFERENCES payroll_runs (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE payroll_payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payroll_payments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY payroll_payments_tenant ON payroll_payments USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON payroll_payments TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON payroll_payments FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX payroll_payments_one_uq ON payroll_payments (company_id, run_id, what) WHERE undone_at IS NULL;
