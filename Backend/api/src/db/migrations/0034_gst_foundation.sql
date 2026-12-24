-- 0034_gst_foundation (T-1901, M12, build step 19): the GST module's ground.
--
--   * gst_rules: platform-maintained, effective-dated statutory values (Q-GST-18 A). Append-only (trigger BKR04):
--     a correction is a new row. Readable by every session, written by platform scope only.
--   * gst_uqc_codes: the GST UQC list (platform data, read-only for sessions; seeded).
--   * gst_company_settings: return frequency, ITC basis (Q-GST-14 A), AATO band; one row per company, created lazily.
--   * gst_rate_classifications: how each 0 % tax rate is classified (Q-GST-13 A).
--   * gst_unit_mappings: free-text item unit -> UQC code (Q-GST-21 A).
--   * Forced RLS on all five tables. Reversible: see 0034_gst_foundation.down.sql.
--> statement-breakpoint

CREATE TABLE gst_rules (
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{2,60}$'),
  effective_from date NOT NULL,
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 40),
  note text NOT NULL CHECK (char_length(note) BETWEEN 3 AND 300),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, effective_from)
);
--> statement-breakpoint

CREATE TABLE gst_uqc_codes (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2,3}$'),
  description text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('quantity','other'))
);
--> statement-breakpoint

CREATE TABLE gst_company_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  return_frequency text NOT NULL DEFAULT 'monthly' CHECK (return_frequency IN ('monthly','quarterly')),
  itc_basis text NOT NULL DEFAULT 'matched_2b' CHECK (itc_basis IN ('matched_2b','books')),
  aato_band text NOT NULL DEFAULT 'upto_5cr' CHECK (aato_band IN ('upto_5cr','above_5cr')),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE gst_rate_classifications (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  tax_rate_id uuid NOT NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK (category IN ('nil_rated','exempt','non_gst')),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, tax_rate_id)
);
--> statement-breakpoint

CREATE TABLE gst_unit_mappings (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  unit text NOT NULL CHECK (unit = upper(btrim(unit)) AND char_length(unit) BETWEEN 1 AND 12),
  uqc text NOT NULL REFERENCES gst_uqc_codes(code),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, unit)
);
--> statement-breakpoint

-- Same pattern as review_history_is_append_only (0019): insert-only even for the table owner.
CREATE FUNCTION gst_rules_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'BKR04';
END $$;
--> statement-breakpoint
CREATE TRIGGER gst_rules_append_only BEFORE UPDATE OR DELETE ON gst_rules FOR EACH ROW EXECUTE FUNCTION gst_rules_is_append_only();
--> statement-breakpoint

-- ------------------------------------------------------------------ grants
REVOKE UPDATE, DELETE ON gst_rules FROM books_app;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON gst_uqc_codes FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON gst_company_settings FROM books_app;
--> statement-breakpoint

-- ------------------------------------------------------------------------ RLS
ALTER TABLE gst_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_rules_read ON gst_rules FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY gst_rules_platform_insert ON gst_rules FOR INSERT WITH CHECK (app_is_platform_scope());
--> statement-breakpoint

ALTER TABLE gst_uqc_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_uqc_codes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_uqc_codes_read ON gst_uqc_codes FOR SELECT USING (true);
--> statement-breakpoint

ALTER TABLE gst_company_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_company_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_company_settings_tenant_isolation ON gst_company_settings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE gst_rate_classifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_rate_classifications FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_rate_classifications_tenant_isolation ON gst_rate_classifications
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE gst_unit_mappings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_unit_mappings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_unit_mappings_tenant_isolation ON gst_unit_mappings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
