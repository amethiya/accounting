-- 0070_practice_statement_reads (T-2621, M18 CA Workspace)
--
-- The client overview and the bulk statement upload read two company tables for the firm's own actively engaged clients
-- without entering each client. SELECT only, the same firm branch as 0042: writes still need a session in the client's own
-- company. The service never returns a balance, a file key or a full account number.
--
-- Reversible: see 0070_practice_statement_reads.down.sql.

CREATE POLICY statement_uploads_firm_select ON statement_uploads FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = statement_uploads.company_id
         AND e.status = 'active'
    )
  );
--> statement-breakpoint
CREATE POLICY bank_accounts_firm_select ON bank_accounts FOR SELECT
  USING (
    app_current_ca_firm() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM ca_firm_clients e
       WHERE e.ca_firm_id = app_current_ca_firm()
         AND e.company_id = bank_accounts.company_id
         AND e.status = 'active'
    )
  );
