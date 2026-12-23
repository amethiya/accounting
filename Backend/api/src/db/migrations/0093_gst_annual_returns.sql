-- 0093_gst_annual_returns (T-5803; M12, M19): where each company's yearly GST return (GSTR-9) stands. Tracking only: the
-- return is filed on the GST portal.
--
--   * One row per company and GST year (`fy_start` 2025 = April 2025 to March 2026), created on the first change. No row
--     means not started, with the need worked out from the books.
--   * `need`: auto = worked out from the sales in the books; required / not_required = someone decided.
--   * Forced RLS: the company, plus a SELECT branch for the firm that actively looks after it (as 0038 does).
--
-- Reversible: see 0093_gst_annual_returns.down.sql.

CREATE TABLE gst_annual_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  fy_start smallint NOT NULL CHECK (fy_start BETWEEN 2017 AND 2100),
  need text NOT NULL DEFAULT 'auto' CHECK (need IN ('auto','required','not_required')),
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','filed')),
  filed_on date,
  arn text CHECK (arn IS NULL OR arn ~ '^[A-Z0-9]{15}$'),
  reconciliation_filed boolean NOT NULL DEFAULT false,
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
  CHECK ((status = 'filed') = (filed_on IS NOT NULL)),
  CHECK (status = 'filed' OR (arn IS NULL AND NOT reconciliation_filed)),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, fy_start)
);
--> statement-breakpoint
REVOKE DELETE ON gst_annual_returns FROM books_app;
--> statement-breakpoint
ALTER TABLE gst_annual_returns ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE gst_annual_returns FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY gst_annual_returns_tenant_isolation ON gst_annual_returns
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY gst_annual_returns_firm_select ON gst_annual_returns FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = gst_annual_returns.company_id
         AND e.status = 'active'
    )
  );
