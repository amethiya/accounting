-- The auditor's lock (T-6506): a password of its own, and what it closes. The database refuses a change to anything locked,
-- whichever module asks (SQLSTATE BKA08, detail `kind|day or name`). Releasing a lock keeps its row.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE audit_passwords (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  password_hash text NOT NULL,
  set_by uuid REFERENCES users(id),
  set_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE audit_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('date', 'ledger', 'voucher')),
  through_date date,
  ledger_id uuid REFERENCES ledgers(id),
  voucher_id uuid REFERENCES vouchers(id),
  note text,
  locked_by uuid REFERENCES users(id),
  locked_at timestamptz NOT NULL DEFAULT now(),
  released_by uuid REFERENCES users(id),
  released_at timestamptz,
  CHECK ((kind = 'voucher') = (through_date IS NULL)),
  CHECK ((kind = 'ledger') = (ledger_id IS NOT NULL)),
  CHECK ((kind = 'voucher') = (voucher_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX audit_locks_live_key ON audit_locks (company_id, kind, COALESCE(ledger_id, voucher_id, company_id)) WHERE released_at IS NULL;
--> statement-breakpoint
ALTER TABLE audit_passwords ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_passwords FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_passwords_tenant ON audit_passwords USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON audit_passwords TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON audit_passwords FROM books_app;
--> statement-breakpoint
ALTER TABLE audit_locks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_locks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_locks_tenant ON audit_locks USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON audit_locks TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON audit_locks FROM books_app;
--> statement-breakpoint
GRANT DELETE ON audit_passwords TO books_app;
--> statement-breakpoint
CREATE FUNCTION accounting_audit_vouchers_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  v_was boolean := TG_OP = 'UPDATE' AND OLD.status = 'posted';
  v_through date;
  v_ledger text;
BEGIN
  IF NOT v_was AND NEW.status <> 'posted' THEN
    RETURN NEW;
  END IF;
  -- Closing a year writes its own transfer entry after the audit; reopening one is a change like any other.
  IF NEW.source_type = 'year_end_close' AND NEW.status = 'posted' THEN
    RETURN NEW;
  END IF;
  SELECT through_date INTO v_through FROM audit_locks WHERE company_id = NEW.company_id AND kind = 'date' AND released_at IS NULL;
  IF v_through IS NOT NULL AND (NEW.voucher_date <= v_through OR (v_was AND OLD.voucher_date <= v_through)) THEN
    RAISE EXCEPTION 'the books are audited through %', v_through USING ERRCODE = 'BKA08', DETAIL = 'date|' || v_through;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF v_was AND EXISTS (SELECT 1 FROM audit_locks WHERE company_id = OLD.company_id AND kind = 'voucher' AND voucher_id = OLD.id AND released_at IS NULL) THEN
      RAISE EXCEPTION 'voucher % is audited', OLD.number USING ERRCODE = 'BKA08', DETAIL = 'voucher|' || COALESCE(OLD.number, '');
    END IF;
    SELECT g.name INTO v_ledger
      FROM voucher_lines l
      JOIN audit_locks a ON a.company_id = l.company_id AND a.kind = 'ledger' AND a.ledger_id = l.ledger_id AND a.released_at IS NULL
      JOIN ledgers g ON g.id = l.ledger_id
     WHERE l.company_id = NEW.company_id AND l.voucher_id = NEW.id AND l.superseded_at IS NULL
       AND (NEW.voucher_date <= a.through_date OR (v_was AND OLD.voucher_date <= a.through_date))
     LIMIT 1;
    IF v_ledger IS NOT NULL THEN
      RAISE EXCEPTION 'ledger % is audited', v_ledger USING ERRCODE = 'BKA08', DETAIL = 'ledger|' || v_ledger;
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER vouchers_zz_audit_guard BEFORE INSERT OR UPDATE ON vouchers FOR EACH ROW EXECUTE FUNCTION accounting_audit_vouchers_guard();
--> statement-breakpoint
CREATE FUNCTION accounting_audit_lines_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  v_ledger text;
BEGIN
  SELECT g.name INTO v_ledger
    FROM vouchers v
    JOIN audit_locks a ON a.company_id = v.company_id AND a.kind = 'ledger' AND a.ledger_id = NEW.ledger_id AND a.released_at IS NULL AND v.voucher_date <= a.through_date
    JOIN ledgers g ON g.id = a.ledger_id
   WHERE v.company_id = NEW.company_id AND v.id = NEW.voucher_id AND v.status = 'posted' AND v.source_type IS DISTINCT FROM 'year_end_close';
  IF v_ledger IS NOT NULL THEN
    RAISE EXCEPTION 'ledger % is audited', v_ledger USING ERRCODE = 'BKA08', DETAIL = 'ledger|' || v_ledger;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER voucher_lines_zz_audit_guard BEFORE INSERT ON voucher_lines FOR EACH ROW EXECUTE FUNCTION accounting_audit_lines_guard();
--> statement-breakpoint
CREATE FUNCTION accounting_audit_opening_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.opening_balance = OLD.opening_balance AND NEW.opening_dr_cr = OLD.opening_dr_cr THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM audit_locks WHERE company_id = NEW.company_id AND released_at IS NULL AND (kind = 'date' OR ledger_id = NEW.id)) THEN
    RAISE EXCEPTION 'ledger % is audited', NEW.name USING ERRCODE = 'BKA08', DETAIL = 'ledger|' || NEW.name;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER ledgers_zz_audit_guard BEFORE UPDATE OF opening_balance, opening_dr_cr ON ledgers FOR EACH ROW EXECUTE FUNCTION accounting_audit_opening_guard();
