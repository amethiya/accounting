-- T-5503: small balances cleared together. One row and one journal for each customer or supplier; the items say which
-- documents it clears, so a journal that waits for approval can be set against them afterwards.

CREATE TABLE small_balance_write_offs (
  id         uuid PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES companies(id),
  client_ref uuid NOT NULL,
  side       text NOT NULL CHECK (side IN ('customers', 'suppliers')),
  party_id   uuid NOT NULL,
  party_name text NOT NULL,
  written_on date NOT NULL,
  ledger_id  uuid NOT NULL,
  amount     numeric(18,2) NOT NULL CHECK (amount > 0),
  voucher_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, client_ref, party_id),
  UNIQUE (voucher_id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id)
);
--> statement-breakpoint
CREATE INDEX small_balance_write_offs_recent_idx ON small_balance_write_offs (company_id, side, created_at DESC);
--> statement-breakpoint
CREATE TABLE small_balance_write_off_items (
  company_id    uuid NOT NULL REFERENCES companies(id),
  write_off_id  uuid NOT NULL,
  target_type   banking_alloc_target NOT NULL,
  target_id     uuid NOT NULL,
  target_number text NOT NULL,
  amount        numeric(18,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (write_off_id, target_type, target_id),
  FOREIGN KEY (company_id, write_off_id) REFERENCES small_balance_write_offs (company_id, id)
);
--> statement-breakpoint
CREATE INDEX small_balance_write_off_items_target_idx ON small_balance_write_off_items (company_id, target_type, target_id);
--> statement-breakpoint
REVOKE UPDATE, DELETE ON small_balance_write_offs, small_balance_write_off_items FROM books_app;
--> statement-breakpoint
ALTER TABLE small_balance_write_offs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE small_balance_write_offs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY small_balance_write_offs_tenant_isolation ON small_balance_write_offs
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE small_balance_write_off_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE small_balance_write_off_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY small_balance_write_off_items_tenant_isolation ON small_balance_write_off_items
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
