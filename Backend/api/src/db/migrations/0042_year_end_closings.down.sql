-- Down migration for 0042_year_end_closings.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0042_year_end_closings.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700042"
-- Drops the closing history, the ITR download history and the firm read branches. Reopen every closed year first: financial_years.status and the period lock are not restored here.

DROP POLICY IF EXISTS financial_years_firm_select ON financial_years;
DROP TABLE IF EXISTS itr_pack_exports;
DROP FUNCTION IF EXISTS itr_pack_exports_is_append_only();
DROP TABLE IF EXISTS financial_year_closings;
DROP FUNCTION IF EXISTS financial_year_closings_guard();

CREATE OR REPLACE FUNCTION accounting_vouchers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_lock date;
BEGIN
  SELECT locked_through INTO v_lock FROM accounting_settings WHERE company_id = NEW.company_id;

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
