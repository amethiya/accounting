-- 0030_reports (T-1701): reports foundation (M9, build step 17).
--
-- The ticket expected 0028, but 0028 (voucher_settlements) and 0029 (file_retention) were merged first,
-- so this is the next free number.
--
--   * report_favourites: one row per (company, user, report key). The key is checked against the shared
--     REPORT_KEYS list in the service, not by an enum, so adding a report needs no migration.
--   * forced RLS, same company policy as 0026_expenses.sql.
--
-- Fully reversible: see 0030_reports.down.sql.
--> statement-breakpoint

CREATE TABLE report_favourites (
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  report_key text NOT NULL CHECK (report_key ~ '^[a-z_]{2,40}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id, report_key)
);
--> statement-breakpoint

ALTER TABLE report_favourites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE report_favourites FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY report_favourites_tenant_isolation ON report_favourites
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
