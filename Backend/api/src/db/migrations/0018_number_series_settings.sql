-- 0018_number_series_settings (T-0902): configurable number series.
--
--   * number_series.start_value (the FY's first number) and updated_by
--   * next_value >= start_value and a prefix-format CHECK (no '/', the separator)
--   * unique lower(prefix) per (company, FY): two series can no longer produce the same
--     voucher number (vouchers is unique on (company_id, number))
--   * company_series_templates: what each new FY's series row starts with
--
-- Existing rows are checked first and the migration refuses (naming them) rather than
-- renaming anything. Reversible: see 0018_number_series_settings.down.sql.

DO $$
DECLARE
  bad text;
BEGIN
  PERFORM set_config('app.scope_type', 'platform', true);
  SELECT string_agg(format('company %s FY %s: %s', company_id, financial_year_id, prefixes), '; ')
    INTO bad
    FROM (
      SELECT company_id, financial_year_id, string_agg(prefix || ' (' || series_key || ')', ', ') AS prefixes
        FROM number_series
       GROUP BY company_id, financial_year_id, lower(prefix)
      HAVING count(*) > 1
    ) d;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'T-0902 up: series share a prefix within a financial year, resolve first: %', bad;
  END IF;
  SELECT string_agg(format('company %s FY %s %s: "%s"', company_id, financial_year_id, series_key, prefix), '; ')
    INTO bad
    FROM number_series
   WHERE prefix !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,9}$';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'T-0902 up: number_series prefixes outside the allowed format, resolve first: %', bad;
  END IF;
  PERFORM set_config('app.scope_type', '', true);
END $$;
--> statement-breakpoint
ALTER TABLE number_series
  ADD COLUMN start_value bigint NOT NULL DEFAULT 1 CHECK (start_value >= 1),
  ADD COLUMN updated_by uuid REFERENCES users(id),
  ADD CONSTRAINT number_series_next_ge_start CHECK (next_value >= start_value),
  ADD CONSTRAINT number_series_prefix_format CHECK (prefix ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,9}$');
--> statement-breakpoint
CREATE UNIQUE INDEX number_series_company_fy_prefix_key ON number_series (company_id, financial_year_id, lower(prefix));
--> statement-breakpoint
CREATE TABLE company_series_templates (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  series_key text NOT NULL CHECK (series_key ~ '^[a-z][a-z_]*\.[a-z][a-z_]*$'),
  prefix text NOT NULL CHECK (prefix ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,9}$'),
  pad_width smallint NOT NULL CHECK (pad_width BETWEEN 1 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, series_key)
);
--> statement-breakpoint
CREATE UNIQUE INDEX company_series_templates_prefix_key ON company_series_templates (company_id, lower(prefix));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON company_series_templates TO books_app;
--> statement-breakpoint
-- 0001's default privileges also grant DELETE on every new table: take it back
-- (a template is reset by writing the default back, never deleted).
REVOKE DELETE ON company_series_templates FROM books_app;
--> statement-breakpoint
ALTER TABLE company_series_templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE company_series_templates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_series_templates_tenant_isolation ON company_series_templates
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
