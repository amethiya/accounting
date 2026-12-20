-- Down migration for 0004_ca_firm_scope.sql.
--
-- Restores migration 0001's `ca_firms_tenant_isolation` policy verbatim (no
-- `ca_firm` read branch, no explicit WITH CHECK) and drops
-- `app_current_ca_firm()`. Reproduces the pre-0004 regression this ticket
-- fixed: a ca_firm-scoped caller (e.g. CA Owner) sees an empty `GET
-- /ca-firms` list again, because RLS no longer lets their own row through.
--
-- This project's migration runner (src/db/migrate.ts, drizzle-orm's
-- node-postgres migrator) has no built-in "down" command — migrations are
-- tracked by content hash in `drizzle.__drizzle_migrations` and only ever
-- applied forward. To roll back locally:
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0004_ca_firm_scope.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE hash = '<the 0004 row's hash>'"
--
-- The second step is only needed if you also want `pnpm db:migrate` to
-- consider 0004 pending again (e.g. to re-apply it). Never edit this file or
-- 0004_ca_firm_scope.sql after either has been applied anywhere — write a new
-- migration instead (HANDOFF §10 "Migrations are always reversible; never
-- edit a merged migration").

DROP POLICY ca_firms_tenant_isolation ON ca_firms;

CREATE POLICY ca_firms_tenant_isolation ON ca_firms
  USING (
    app_is_platform_scope()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
    OR EXISTS (
      SELECT 1 FROM ca_firm_clients c
      WHERE c.ca_firm_id = ca_firms.id AND c.company_id = app_current_company()
    )
  );

DROP FUNCTION IF EXISTS app_current_ca_firm();
