-- T-4202: voucher_settlements (Q-FU-01 A). Matches money that reached a party ledger outside Banking (statement rows,
-- manual receipt/payment vouchers, journals) to specific invoices, bills and expenses. Changes open balances only; never the books.
--   * Owned by the banking module; mirrors banking_allocations (forced RLS, rows are released never deleted).
--   * BKS01 guard: amount, voucher, party, side, target are write-once; a released row is final; only released_* may change, once.
-- No change to any existing table: dropping this table returns to the previous behaviour.

CREATE TABLE voucher_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  voucher_id uuid NOT NULL,
  party_id uuid NOT NULL,
  side text NOT NULL CHECK (side IN ('credit','debit')),
  line_no smallint NOT NULL CHECK (line_no BETWEEN 1 AND 200),
  target_type banking_alloc_target NOT NULL,
  target_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  effect banking_alloc_effect NOT NULL,
  released_at timestamptz,
  released_by uuid REFERENCES users(id),
  release_reason banking_alloc_release,
  CHECK ((released_at IS NULL) = (release_reason IS NULL)),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id)
);
--> statement-breakpoint

CREATE UNIQUE INDEX voucher_settlements_live_key ON voucher_settlements (voucher_id, target_type, target_id) WHERE released_at IS NULL;
--> statement-breakpoint

CREATE INDEX voucher_settlements_target_idx ON voucher_settlements (company_id, target_type, target_id) WHERE released_at IS NULL;
--> statement-breakpoint

CREATE INDEX voucher_settlements_voucher_idx ON voucher_settlements (company_id, voucher_id);
--> statement-breakpoint

-- ------------------------------------------------------------------ guard (BKS01)

CREATE FUNCTION voucher_settlements_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'voucher_settlements rows are never deleted (HANDOFF section 9.10): release them instead' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.released_at IS NOT NULL THEN
    RAISE EXCEPTION 'a released voucher settlement is final' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.voucher_id IS DISTINCT FROM OLD.voucher_id
     OR NEW.party_id IS DISTINCT FROM OLD.party_id
     OR NEW.side IS DISTINCT FROM OLD.side
     OR NEW.line_no IS DISTINCT FROM OLD.line_no
     OR NEW.target_type IS DISTINCT FROM OLD.target_type
     OR NEW.target_id IS DISTINCT FROM OLD.target_id
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.effect IS DISTINCT FROM OLD.effect
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'voucher settlement amount, voucher, party, side and target are write-once: release the row and add a new one' USING ERRCODE = 'BKS01';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER voucher_settlements_guard BEFORE UPDATE OR DELETE ON voucher_settlements FOR EACH ROW EXECUTE FUNCTION voucher_settlements_guard();
--> statement-breakpoint

REVOKE DELETE ON voucher_settlements FROM books_app;
--> statement-breakpoint

ALTER TABLE voucher_settlements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE voucher_settlements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY voucher_settlements_tenant_isolation ON voucher_settlements
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
