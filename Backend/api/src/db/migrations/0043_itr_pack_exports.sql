-- 0043_itr_pack_exports (T-2005, M47, build step 20): a record of every ITR working-papers download.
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
