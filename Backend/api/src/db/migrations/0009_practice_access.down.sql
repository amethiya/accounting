-- Down migration for 0009_practice_access.sql (T-0601).
--
-- Drops the engagement lifecycle, the staff table and the revoke guard, and
-- restores the 0001 `companies` / `ca_firm_clients` policies and the 0005
-- `ca_firms` policy verbatim. Engagement history (status, staff) is lost.
-- Rows already in `ca_firm_clients` stay, as in 0001.
--
-- Run (no built-in down command, see 0004's down file):
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0009_practice_access.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700006"
-- Never edit this file or 0009_practice_access.sql after either has been
-- applied anywhere (HANDOFF §10).

DROP TRIGGER ca_firm_clients_revoke_guard ON ca_firm_clients;
DROP FUNCTION ca_firm_clients_revoke_guard();

DROP TABLE ca_firm_client_staff;

DROP POLICY ca_firm_clients_select ON ca_firm_clients;
DROP POLICY ca_firm_clients_insert ON ca_firm_clients;
DROP POLICY ca_firm_clients_update ON ca_firm_clients;
DROP POLICY ca_firm_clients_delete ON ca_firm_clients;
CREATE POLICY ca_firm_clients_tenant_isolation ON ca_firm_clients
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

DROP POLICY companies_tenant_isolation ON companies;
CREATE POLICY companies_tenant_isolation ON companies
  USING (
    app_is_platform_scope()
    OR id = app_current_company()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
  )
  WITH CHECK (
    app_is_platform_scope()
    OR id = app_current_company()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
  );

DROP POLICY ca_firms_tenant_isolation ON ca_firms;
CREATE POLICY ca_firms_tenant_isolation ON ca_firms
  USING (
    app_is_platform_scope()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
    OR EXISTS (
      SELECT 1 FROM ca_firm_clients c
      WHERE c.ca_firm_id = ca_firms.id AND c.company_id = app_current_company()
    )
    OR id = app_current_ca_firm()
  )
  WITH CHECK (
    app_is_platform_scope()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  );

DROP INDEX ca_firm_clients_partner_idx;
DROP INDEX ca_firm_clients_active_company_idx;
DROP INDEX ca_firm_clients_id_firm_company_key;
ALTER TABLE ca_firm_clients DROP CONSTRAINT ca_firm_clients_firm_partner_fk;
ALTER TABLE ca_firm_clients
  DROP COLUMN partner_id,
  DROP COLUMN created_by,
  DROP COLUMN status_changed_by,
  DROP COLUMN status_changed_at,
  DROP COLUMN status;
ALTER TABLE ca_firms DROP CONSTRAINT ca_firms_id_partner_key;
DROP TYPE engagement_status;
