-- Row-level security and the insert-only audit guarantee (HANDOFF §5.4, §9.3, §9.8).
--
-- Two mechanisms, deliberately separate from the application:
--
--   1. The API connects as `books_app`, a role that is NOT the table owner and
--      is therefore subject to RLS. Migrations keep running as the owner. This
--      is what makes RLS a real second line of defence rather than decoration —
--      an owner connection would bypass every policy silently.
--
--   2. The audit log rejects UPDATE and DELETE at the database level, so the
--      guarantee survives any future code that forgets it.
--
-- Policies read these per-request session variables, set by the tenancy plugin
-- inside the same connection that serves the request:
--
--   app.user_id     the authenticated user
--   app.scope_type  platform | partner | ca_firm | company
--   app.company_id  the active company, when the scope is a company
--   app.partner_id  the active partner, when the scope is a partner
--
-- `current_setting(..., true)` returns NULL rather than raising when a variable
-- is unset, so an unconfigured connection sees nothing. That is the intended
-- fail-closed behaviour.

-- ---------------------------------------------------------------- app role

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'books_app') THEN
    CREATE ROLE books_app LOGIN PASSWORD 'books_app';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO books_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO books_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO books_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO books_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO books_app;

-- The audit log is append-only for the application, at the grant level as well
-- as the trigger level below.
REVOKE UPDATE, DELETE ON audit_log FROM books_app;

-- ------------------------------------------------------------- helper

CREATE OR REPLACE FUNCTION app_current_company() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.company_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_current_partner() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.partner_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_is_platform_scope() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.scope_type', true), ''), '') = 'platform';
$$;

-- ------------------------------------------------------------- companies

ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies FORCE ROW LEVEL SECURITY;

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

-- --------------------------------------------------- company_memberships

ALTER TABLE company_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_memberships FORCE ROW LEVEL SECURITY;

CREATE POLICY company_memberships_tenant_isolation ON company_memberships
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- ------------------------------------------------------- ca_firm_clients

ALTER TABLE ca_firm_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE ca_firm_clients FORCE ROW LEVEL SECURITY;

CREATE POLICY ca_firm_clients_tenant_isolation ON ca_firm_clients
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());

-- --------------------------------------------------------------- ca_firms

ALTER TABLE ca_firms ENABLE ROW LEVEL SECURITY;
ALTER TABLE ca_firms FORCE ROW LEVEL SECURITY;

CREATE POLICY ca_firms_tenant_isolation ON ca_firms
  USING (
    app_is_platform_scope()
    OR (partner_id IS NOT NULL AND partner_id = app_current_partner())
    OR EXISTS (
      SELECT 1 FROM ca_firm_clients c
      WHERE c.ca_firm_id = ca_firms.id AND c.company_id = app_current_company()
    )
  );

-- --------------------------------------------------------------- audit_log

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

-- Reading is company-scoped; platform-scope entries (company_id null) are only
-- visible to platform users.
CREATE POLICY audit_log_read ON audit_log FOR SELECT
  USING (
    app_is_platform_scope()
    OR (company_id IS NOT NULL AND company_id = app_current_company())
  );

CREATE POLICY audit_log_append ON audit_log FOR INSERT
  WITH CHECK (
    app_is_platform_scope()
    OR company_id IS NULL
    OR company_id = app_current_company()
  );

-- Insert-only, enforced regardless of grants, role, or future code.
CREATE OR REPLACE FUNCTION audit_log_is_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is insert-only (HANDOFF rule 3): % is not permitted', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER audit_log_no_update
  BEFORE UPDATE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();

CREATE TRIGGER audit_log_no_delete
  BEFORE DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();

-- ------------------------------------------------------------ user_sessions
--
-- Sessions are per-user, not per-company, so isolation is by user rather than
-- tenant. A user may only ever see their own sessions; platform support staff
-- read them through an endpoint that runs in platform scope.

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions FORCE ROW LEVEL SECURITY;

CREATE POLICY user_sessions_own_or_platform ON user_sessions
  USING (
    app_is_platform_scope()
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  )
  WITH CHECK (
    app_is_platform_scope()
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  );
