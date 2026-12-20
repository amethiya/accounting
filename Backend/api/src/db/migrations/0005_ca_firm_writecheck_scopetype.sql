-- T-0209 review finding 4 — migration 0004's `ca_firms` `WITH CHECK` reads:
--
--   app_is_platform_scope()
--   OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
--
-- `app_current_partner()` is populated for a COMPANY-scope session too
-- (`resolveCompanyScope`/`tenancy.plugin.ts` sets `app.partner_id` to the
-- active company's owning partner, so joins that need it don't have to
-- re-derive it). That means a plain company-scope session — never intended
-- to write to `ca_firms` at all — satisfies the second branch of the WITH
-- CHECK for any `ca_firms` row owned by its own partner, purely because
-- `partner_id = app_current_partner()` says nothing about *which scope type*
-- the session is actually in. Reviewer reproduced this directly: a
-- company-scope session can INSERT/UPDATE a `ca_firms` row under its own
-- partner.
--
-- This migration tightens the second branch to also require the session be
-- genuinely partner-scoped (`app.scope_type = 'partner'`), matching the
-- ticket's stated intent for the WITH CHECK: "platform scope or the owning
-- partner only". The read (`USING`) expression is untouched — this is a
-- write-path-only fix — and the ca_firm branch 0004 added to USING stays
-- excluded from WITH CHECK exactly as it was (a CA firm may read its own
-- row, never write to itself).
--
-- Do not edit 0004_ca_firm_scope.sql — it is already applied/reviewed.

CREATE OR REPLACE FUNCTION app_is_partner_scope() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.scope_type', true), ''), '') = 'partner';
$$;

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
