-- Down migration for 0005_ca_firm_writecheck_scopetype.sql.
--
-- Restores 0004's `ca_firms_tenant_isolation` policy verbatim (WITH CHECK
-- keyed on `partner_id = app_current_partner()` alone, without the
-- `app_is_partner_scope()` guard) and drops `app_is_partner_scope()`.
-- Reproduces the pre-0005 regression this migration fixed: a company-scope
-- session can once again INSERT/UPDATE a `ca_firms` row owned by its own
-- partner.
--
-- This project's migration runner has no built-in "down" command —
-- migrations are tracked by content hash in `drizzle.__drizzle_migrations`
-- and only ever applied forward. To roll back locally:
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0005_ca_firm_writecheck_scopetype.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE hash = '<the 0005 row's hash>'"
--
-- Never edit this file or 0005_ca_firm_writecheck_scopetype.sql after either
-- has been applied anywhere — write a new migration instead (HANDOFF §10).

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
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
  );

DROP FUNCTION IF EXISTS app_is_partner_scope();
