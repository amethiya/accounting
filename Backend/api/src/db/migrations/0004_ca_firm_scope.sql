-- T-0209 — a ca_firm-scoped caller (CA Owner/Manager/Staff/Article, acting AS
-- their own firm rather than as a company or a partner) could not read their
-- own `ca_firms` row at all: migration 0001's read policy had three branches
-- (platform, owning partner, engaged company via ca_firm_clients) but no
-- fourth branch for "the row is me". `GET /ca-firms` for a CA Owner returned
-- an empty list even though the route now exists (this ticket) purely
-- because the RLS policy never let the row through.
--
-- This migration adds that fourth branch, and — separately — makes the
-- policy's WITH CHECK explicit for the first time. 0001 declared USING only;
-- Postgres falls back to the USING expression for WITH CHECK when none is
-- given, so writes were already implicitly gated by the same three read
-- branches. Writing it out explicitly here does two things: it documents the
-- intent (a CA firm may read its own row but must never be able to write to
-- itself — rename itself, change its registration number, or move itself
-- under a different partner), and it DELIBERATELY OMITS the new ca_firm
-- branch from WITH CHECK, so the new read visibility this migration adds
-- cannot be mistaken for write access.

CREATE OR REPLACE FUNCTION app_current_ca_firm() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.ca_firm_id', true), '')::uuid;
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
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
  );
