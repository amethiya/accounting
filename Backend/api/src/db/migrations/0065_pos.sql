-- Shop billing: the counter settings, cashier shifts and their cash, and the sales and returns made at the counter.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE pos_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  walk_in_party_id uuid,
  cash_ledger_id uuid,
  upi_ledger_id uuid,
  card_ledger_id uuid,
  max_discount_percent numeric(5,2) CHECK (max_discount_percent BETWEEN 0 AND 100),
  receipt_note text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id),
  FOREIGN KEY (company_id, walk_in_party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, cash_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, upi_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, card_ledger_id) REFERENCES ledgers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE pos_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY pos_settings_tenant ON pos_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pos_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON pos_settings FROM books_app;
--> statement-breakpoint
CREATE TABLE pos_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  cash_ledger_id uuid NOT NULL,
  opening_cash numeric(18,2) NOT NULL CHECK (opening_cash >= 0),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  -- Fixed when the drawer is counted; later changes to the sales do not move them.
  expected_cash numeric(18,2),
  counted_cash numeric(18,2) CHECK (counted_cash >= 0),
  note text,
  settle_reason text,
  settled_at timestamptz,
  voucher_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  CHECK ((closed_at IS NULL) = (counted_cash IS NULL)),
  FOREIGN KEY (company_id, cash_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE pos_shifts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos_shifts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY pos_shifts_tenant ON pos_shifts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pos_shifts TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON pos_shifts FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX pos_shifts_open_uq ON pos_shifts (company_id, user_id) WHERE closed_at IS NULL;
--> statement-breakpoint
CREATE INDEX pos_shifts_opened_idx ON pos_shifts (company_id, opened_at);
--> statement-breakpoint
CREATE TABLE pos_cash_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  shift_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  ledger_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  note text,
  voucher_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, shift_id) REFERENCES pos_shifts (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE pos_cash_moves ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos_cash_moves FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY pos_cash_moves_tenant ON pos_cash_moves USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pos_cash_moves TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON pos_cash_moves FROM books_app;
--> statement-breakpoint
CREATE INDEX pos_cash_moves_shift_idx ON pos_cash_moves (company_id, shift_id);
--> statement-breakpoint
CREATE TABLE pos_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  shift_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('sale', 'return')),
  -- The sales invoice or credit note, which holds the lines, tax and total.
  document_id uuid NOT NULL,
  original_id uuid,
  client_ref text NOT NULL,
  sold_on date NOT NULL,
  cash_received numeric(18,2),
  change_given numeric(18,2) NOT NULL DEFAULT 0 CHECK (change_given >= 0),
  on_account numeric(18,2) NOT NULL DEFAULT 0 CHECK (on_account >= 0),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, client_ref),
  UNIQUE (company_id, document_id),
  CHECK ((kind = 'return') = (original_id IS NOT NULL)),
  FOREIGN KEY (company_id, shift_id) REFERENCES pos_shifts (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, original_id) REFERENCES pos_sales (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE pos_sales ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos_sales FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY pos_sales_tenant ON pos_sales USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pos_sales TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON pos_sales FROM books_app;
--> statement-breakpoint
CREATE INDEX pos_sales_shift_idx ON pos_sales (company_id, shift_id);
--> statement-breakpoint
CREATE INDEX pos_sales_day_idx ON pos_sales (company_id, sold_on);
--> statement-breakpoint
CREATE TABLE pos_tenders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  sale_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('cash', 'upi', 'card')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  reference text,
  -- The banking receipt, or the payment that refunds a return.
  banking_document_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, sale_id) REFERENCES pos_sales (company_id, id),
  FOREIGN KEY (company_id, banking_document_id) REFERENCES banking_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE pos_tenders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos_tenders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY pos_tenders_tenant ON pos_tenders USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pos_tenders TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON pos_tenders FROM books_app;
--> statement-breakpoint
CREATE INDEX pos_tenders_sale_idx ON pos_tenders (company_id, sale_id);
