-- 0044_year_end_firm_read (T-2006, M11 + M47, build step 20): the practice year-end board reads these three tables for the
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
