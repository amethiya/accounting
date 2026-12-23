-- 0042_year_end_closings (T-2001, M11, build step 20): the history of every year-end close and reopen.
--
--   * financial_year_closings: one row per close. A reopen flips that row to `reopened`; closing again inserts a new row.
--     At most one `closed` row per year. `financial_years.status` stays the switch the voucher date guard reads (BKA05).
--   * Nothing else on a row ever changes and rows are never deleted.
--   * accounting_vouchers_guard is replaced (same rules) so voucher writes and a close cannot run at the same time.
--   * Reversible: see 0042_year_end_closings.down.sql.
--> statement-breakpoint

CREATE TABLE financial_year_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  status text NOT NULL CHECK (status IN ('closed','reopened')),
  entity_type company_entity_type NOT NULL,
  -- Signed: a profit is positive, a loss negative.
  net_profit numeric(18,2) NOT NULL,
  closing_stock numeric(18,2) NOT NULL DEFAULT 0,
  -- Null when the net result is zero (no journal).
  transfer_voucher_id uuid,
  FOREIGN KEY (company_id, transfer_voucher_id) REFERENCES vouchers (company_id, id),
  appropriation jsonb NOT NULL DEFAULT '[]',
  acknowledged_warnings jsonb NOT NULL DEFAULT '[]',
  snapshot jsonb NOT NULL,
  snapshot_hash char(64) NOT NULL,
  lock_before_close date,
  lock_after_close date NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  closed_by uuid NOT NULL REFERENCES users(id),
  closed_at timestamptz NOT NULL DEFAULT now(),
  reopened_by uuid REFERENCES users(id),
  reopened_at timestamptz,
  reopen_reason text CHECK (reopen_reason IS NULL OR char_length(reopen_reason) BETWEEN 10 AND 500),
  CHECK (status = 'closed' OR (reopened_by IS NOT NULL AND reopened_at IS NOT NULL AND reopen_reason IS NOT NULL)),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX financial_year_closings_one_closed ON financial_year_closings (company_id, financial_year_id) WHERE status = 'closed';
--> statement-breakpoint
CREATE INDEX financial_year_closings_fy_idx ON financial_year_closings (company_id, financial_year_id, closed_at DESC);
--> statement-breakpoint

-- The only change a row allows: closed -> reopened, with who, when and why.
CREATE FUNCTION financial_year_closings_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'year-end closings are never deleted' USING ERRCODE = 'BKA03';
  END IF;
  IF OLD.status <> 'closed' OR NEW.status <> 'reopened'
     OR (to_jsonb(NEW) - ARRAY['status','reopened_by','reopened_at','reopen_reason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','reopened_by','reopened_at','reopen_reason']) THEN
    RAISE EXCEPTION 'a year-end closing can only be marked reopened' USING ERRCODE = 'BKA03';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER financial_year_closings_guard BEFORE UPDATE OR DELETE ON financial_year_closings
  FOR EACH ROW EXECUTE FUNCTION financial_year_closings_guard();
--> statement-breakpoint
REVOKE DELETE ON financial_year_closings FROM books_app;
--> statement-breakpoint

ALTER TABLE financial_year_closings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE financial_year_closings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY financial_year_closings_tenant_isolation ON financial_year_closings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

CREATE OR REPLACE FUNCTION accounting_vouchers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_lock date;
BEGIN
  -- 0042: FOR SHARE makes every voucher write wait for a year-end close or reopen in progress (which holds this row
  -- FOR UPDATE) and then read the new lock, so nothing can slip into a year while it is being closed.
  SELECT locked_through INTO v_lock FROM accounting_settings WHERE company_id = NEW.company_id FOR SHARE;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'posted') THEN
      RAISE EXCEPTION 'a voucher can only be inserted as draft or posted' USING ERRCODE = 'BKA03';
    END IF;
    IF NEW.status = 'posted' AND v_lock IS NOT NULL AND NEW.voucher_date <= v_lock THEN
      RAISE EXCEPTION 'books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION 'a voucher''s id and company never change' USING ERRCODE = 'BKA03';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % voucher is immutable', OLD.status USING ERRCODE = 'BKA03';
  END IF;
  IF NOT (
       (OLD.status = 'draft'  AND NEW.status IN ('draft', 'posted', 'discarded'))
    OR (OLD.status = 'posted' AND NEW.status IN ('posted', 'voided'))
  ) THEN
    RAISE EXCEPTION 'voucher status cannot go from % to %', OLD.status, NEW.status USING ERRCODE = 'BKA03';
  END IF;
  IF OLD.status = 'posted' THEN
    IF NEW.voucher_type <> OLD.voucher_type
       OR NEW.number IS DISTINCT FROM OLD.number
       OR NEW.number_seq IS DISTINCT FROM OLD.number_seq
       OR NEW.series_key IS DISTINCT FROM OLD.series_key
       OR NEW.source_module <> OLD.source_module
       OR NEW.source_type IS DISTINCT FROM OLD.source_type
       OR NEW.source_id IS DISTINCT FROM OLD.source_id
       OR NEW.source_group_id IS DISTINCT FROM OLD.source_group_id
       OR NEW.financial_year_id <> OLD.financial_year_id
       OR NEW.reverses_voucher_id IS DISTINCT FROM OLD.reverses_voucher_id
       OR NEW.created_by <> OLD.created_by THEN
      RAISE EXCEPTION 'type, number, source and financial year of a posted voucher are immutable' USING ERRCODE = 'BKA03';
    END IF;
    IF NEW.status = 'posted' AND NEW.version <> OLD.version + 1 THEN
      RAISE EXCEPTION 'editing a posted voucher must bump its version by one' USING ERRCODE = 'BKA03';
    END IF;
  END IF;

  -- Period lock: any change that touches a posted voucher, old or new date.
  IF v_lock IS NOT NULL THEN
    IF (OLD.status = 'posted' AND OLD.voucher_date <= v_lock)
       OR (NEW.status = 'posted' AND NEW.voucher_date <= v_lock) THEN
      RAISE EXCEPTION 'books are locked through %', v_lock USING ERRCODE = 'BKA02', DETAIL = v_lock::text;
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- (T-2005, M47, build step 20): a record of every ITR working-papers download.
-- The file itself is not stored: it is rebuilt from the books on demand. Append-only.
--> statement-breakpoint
CREATE TABLE itr_pack_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  provisional boolean NOT NULL,
  sections text[] NOT NULL,
  sha256 char(64) NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  exported_by uuid NOT NULL REFERENCES users(id),
  exported_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX itr_pack_exports_company_fy_idx ON itr_pack_exports (company_id, financial_year_id, exported_at DESC);
--> statement-breakpoint
CREATE FUNCTION itr_pack_exports_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'BKA03';
END $$;
--> statement-breakpoint
CREATE TRIGGER itr_pack_exports_append_only BEFORE UPDATE OR DELETE ON itr_pack_exports
  FOR EACH ROW EXECUTE FUNCTION itr_pack_exports_is_append_only();
--> statement-breakpoint
REVOKE UPDATE, DELETE ON itr_pack_exports FROM books_app;
--> statement-breakpoint
ALTER TABLE itr_pack_exports ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE itr_pack_exports FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY itr_pack_exports_tenant_isolation ON itr_pack_exports
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
-- (T-2006, M11 + M47, build step 20): the practice year-end board reads these three tables for the
-- firm's own actively engaged clients without entering each client. SELECT only; the service never selects a figure.
--> statement-breakpoint
CREATE POLICY financial_years_firm_select ON financial_years FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = financial_years.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY financial_year_closings_firm_select ON financial_year_closings FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = financial_year_closings.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY itr_pack_exports_firm_select ON itr_pack_exports FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = itr_pack_exports.company_id
         AND e.status = 'active'
    )
  );
