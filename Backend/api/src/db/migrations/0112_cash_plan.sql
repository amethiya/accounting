-- Cash in the next 90 days: the company's limit and habits, and the regular money in and out it typed in. The plan itself is
-- worked out when asked for, never stored.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE cash_plan_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  min_balance numeric(18,2) NOT NULL DEFAULT 0 CHECK (min_balance >= 0),
  customer_delay_days integer NOT NULL DEFAULT 0 CHECK (customer_delay_days BETWEEN 0 AND 90),
  warn boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id)
);
--> statement-breakpoint
ALTER TABLE cash_plan_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cash_plan_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY cash_plan_settings_tenant ON cash_plan_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON cash_plan_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON cash_plan_settings FROM books_app;
--> statement-breakpoint
CREATE TABLE cash_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  repeat text NOT NULL CHECK (repeat IN ('once', 'week', 'month', 'quarter', 'year')),
  starts_on date NOT NULL,
  ends_on date CHECK (ends_on >= starts_on),
  removed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE cash_plan_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cash_plan_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY cash_plan_items_tenant ON cash_plan_items USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON cash_plan_items TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON cash_plan_items FROM books_app;
