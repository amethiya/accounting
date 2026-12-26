-- Trading accounts for each line of business: the lines, and which items and ledgers belong to each.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE trading_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE trading_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE trading_accounts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY trading_accounts_tenant ON trading_accounts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON trading_accounts TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON trading_accounts FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX trading_accounts_name_uq ON trading_accounts (company_id, lower(name));
--> statement-breakpoint
CREATE TABLE trading_account_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL,
  account_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, item_id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, account_id) REFERENCES trading_accounts (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE trading_account_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE trading_account_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY trading_account_items_tenant ON trading_account_items USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON trading_account_items TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON trading_account_items FROM books_app;
--> statement-breakpoint
CREATE TABLE trading_account_ledgers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  ledger_id uuid NOT NULL,
  account_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, ledger_id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, account_id) REFERENCES trading_accounts (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE trading_account_ledgers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE trading_account_ledgers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY trading_account_ledgers_tenant ON trading_account_ledgers USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON trading_account_ledgers TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON trading_account_ledgers FROM books_app;
