-- T-0601 — practice access: engagements with a lifecycle, per-client staff
-- assignment, and a tightened second line of defence (RLS) for companies and
-- ca_firms.
--
-- 1. `ca_firm_clients` becomes an engagement: status (active / ended /
--    revoked), who changed it and when. `ended` = ended by the firm, partner
--    or platform; `revoked` = revoked by the client. Only the client or the
--    platform can move `revoked` back to `active` (trigger below).
-- 2. `ca_firm_client_staff` says which firm users are assigned to which
--    engagement. A composite FK ties each row to its engagement's own
--    (firm, company) pair.
-- 3. RLS tightening. `companies_tenant_isolation` (0001) and the `ca_firms`
--    USING clause (0004/0005) admitted `partner_id = app_current_partner()`
--    without checking the scope TYPE. `tenancy.plugin` sets `app.partner_id`
--    for every company session, so a company session could read every
--    company of the same partner. The partner branch now also requires
--    `app_is_partner_scope()`. A new ca_firm branch lets a ca_firm session
--    read the companies its firm is engaged on (read only: no ca_firm branch
--    in any WITH CHECK on companies).
--
-- Deviation from the ticket text (reported in the hand-off): `ca_firm_clients`
-- carries a denormalised `partner_id`, kept consistent by a composite FK to
-- `ca_firms (id, partner_id)`. The ticket's partner branch on `ca_firm_clients`
-- was `EXISTS (SELECT 1 FROM ca_firms ...)`, but `ca_firms`' own policy reads
-- `ca_firm_clients`, and Postgres rejects that cycle ("infinite recursion
-- detected in policy for relation"). The column keeps this policy
-- self-contained. The INSERT policy also omits the ca_firm branch, so a firm
-- session can never mint an engagement for a company it picked (D9).

CREATE TYPE engagement_status AS ENUM ('active', 'ended', 'revoked');
--> statement-breakpoint
ALTER TABLE ca_firms ADD CONSTRAINT ca_firms_id_partner_key UNIQUE (id, partner_id);
--> statement-breakpoint
ALTER TABLE ca_firm_clients
  ADD COLUMN status engagement_status NOT NULL DEFAULT 'active',
  ADD COLUMN status_changed_at timestamptz,
  ADD COLUMN status_changed_by uuid REFERENCES users(id),
  ADD COLUMN created_by uuid REFERENCES users(id),
  ADD COLUMN partner_id uuid;
--> statement-breakpoint
UPDATE ca_firm_clients c SET partner_id = f.partner_id FROM ca_firms f WHERE f.id = c.ca_firm_id;
--> statement-breakpoint
ALTER TABLE ca_firm_clients
  ADD CONSTRAINT ca_firm_clients_firm_partner_fk
  FOREIGN KEY (ca_firm_id, partner_id) REFERENCES ca_firms (id, partner_id);
--> statement-breakpoint
CREATE UNIQUE INDEX ca_firm_clients_id_firm_company_key ON ca_firm_clients (id, ca_firm_id, company_id);
--> statement-breakpoint
CREATE INDEX ca_firm_clients_active_company_idx ON ca_firm_clients (company_id, ca_firm_id) WHERE status = 'active';
--> statement-breakpoint
CREATE INDEX ca_firm_clients_partner_idx ON ca_firm_clients (partner_id) WHERE partner_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE ca_firm_client_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id uuid NOT NULL,
  ca_firm_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  FOREIGN KEY (engagement_id, ca_firm_id, company_id)
    REFERENCES ca_firm_clients (id, ca_firm_id, company_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX ca_firm_client_staff_engagement_user_key ON ca_firm_client_staff (engagement_id, user_id);
--> statement-breakpoint
CREATE INDEX ca_firm_client_staff_user_company_idx ON ca_firm_client_staff (user_id, company_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ca_firm_client_staff TO books_app;
--> statement-breakpoint
-- Backfill: the legacy `companies.ca_firm_id` meant "this firm works on this company".
INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id)
  SELECT c.ca_firm_id, c.id, f.partner_id
    FROM companies c JOIN ca_firms f ON f.id = c.ca_firm_id
   WHERE c.ca_firm_id IS NOT NULL
  ON CONFLICT (ca_firm_id, company_id) DO NOTHING;
--> statement-breakpoint

-- ------------------------------------------------------------ RLS: companies

DROP POLICY companies_tenant_isolation ON companies;
--> statement-breakpoint
CREATE POLICY companies_tenant_isolation ON companies
  USING (
    app_is_platform_scope()
    OR id = app_current_company()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
    OR (
      app_current_ca_firm() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
        WHERE e.company_id = companies.id AND e.ca_firm_id = app_current_ca_firm()
      )
    )
  )
  WITH CHECK (
    app_is_platform_scope()
    OR id = app_current_company()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  );
--> statement-breakpoint

-- ------------------------------------------------------------ RLS: ca_firms

DROP POLICY ca_firms_tenant_isolation ON ca_firms;
--> statement-breakpoint
CREATE POLICY ca_firms_tenant_isolation ON ca_firms
  USING (
    app_is_platform_scope()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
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
--> statement-breakpoint

-- ------------------------------------------------------ RLS: ca_firm_clients

DROP POLICY ca_firm_clients_tenant_isolation ON ca_firm_clients;
--> statement-breakpoint
CREATE POLICY ca_firm_clients_select ON ca_firm_clients FOR SELECT
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  );
--> statement-breakpoint
-- No ca_firm branch: a firm session cannot create an engagement (D9).
CREATE POLICY ca_firm_clients_insert ON ca_firm_clients FOR INSERT
  WITH CHECK (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  );
--> statement-breakpoint
CREATE POLICY ca_firm_clients_update ON ca_firm_clients FOR UPDATE
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  )
  WITH CHECK (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
    OR (app_is_partner_scope() AND partner_id IS NOT NULL AND partner_id = app_current_partner())
  );
--> statement-breakpoint
-- Engagements are never hard-deleted by the application (history matters).
CREATE POLICY ca_firm_clients_delete ON ca_firm_clients FOR DELETE
  USING (app_is_platform_scope());
--> statement-breakpoint

-- -------------------------------------------------- RLS: ca_firm_client_staff

ALTER TABLE ca_firm_client_staff ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ca_firm_client_staff FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The client never writes staff rows: reads only, through company_id.
CREATE POLICY ca_firm_client_staff_select ON ca_firm_client_staff FOR SELECT
  USING (
    app_is_platform_scope()
    OR ca_firm_id = app_current_ca_firm()
    OR company_id = app_current_company()
    OR (
      app_is_partner_scope()
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
        WHERE e.id = ca_firm_client_staff.engagement_id
          AND e.partner_id IS NOT NULL AND e.partner_id = app_current_partner()
      )
    )
  );
--> statement-breakpoint
CREATE POLICY ca_firm_client_staff_write ON ca_firm_client_staff FOR ALL
  USING (
    app_is_platform_scope()
    OR ca_firm_id = app_current_ca_firm()
    OR (
      app_is_partner_scope()
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
        WHERE e.id = ca_firm_client_staff.engagement_id
          AND e.partner_id IS NOT NULL AND e.partner_id = app_current_partner()
      )
    )
  )
  WITH CHECK (
    app_is_platform_scope()
    OR ca_firm_id = app_current_ca_firm()
    OR (
      app_is_partner_scope()
      AND EXISTS (
        SELECT 1 FROM ca_firm_clients e
        WHERE e.id = ca_firm_client_staff.engagement_id
          AND e.partner_id IS NOT NULL AND e.partner_id = app_current_partner()
      )
    )
  );
--> statement-breakpoint

-- ----------------------------------------------------------- revoke guard

CREATE FUNCTION ca_firm_clients_revoke_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- An engagement's identity never changes: re-pointing a row at another
  -- company (or firm) would let a session that may UPDATE its own rows attach
  -- itself to a company it picked (D9). `partner_id` may only be filled in
  -- (legacy NULL) or changed by the platform.
  IF NEW.ca_firm_id <> OLD.ca_firm_id OR NEW.company_id <> OLD.company_id
     OR (OLD.partner_id IS NOT NULL AND NEW.partner_id IS DISTINCT FROM OLD.partner_id AND NOT app_is_platform_scope()) THEN
    RAISE EXCEPTION 'an engagement''s firm, company and partner cannot be changed (T-0601 D9)'
      USING ERRCODE = 'restrict_violation';
  END IF;
  -- `ended` (by the firm, partner or platform) is re-linked only by a partner
  -- or the platform (D8, endpoint #8), never by the firm itself.
  IF OLD.status = 'ended' AND NEW.status = 'active'
     AND NOT (app_is_platform_scope() OR app_is_partner_scope()) THEN
    RAISE EXCEPTION 'only a partner or the platform can re-link an ended engagement (T-0601 D8)'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status = 'revoked' AND NEW.status <> 'revoked' THEN
    IF NOT (
      app_is_platform_scope()
      OR (
        COALESCE(NULLIF(current_setting('app.scope_type', true), ''), '') = 'company'
        AND NEW.company_id = app_current_company()
      )
    ) THEN
      RAISE EXCEPTION 'only the client company or the platform can restore a revoked engagement (T-0601 D8)'
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ca_firm_clients_revoke_guard
  BEFORE UPDATE ON ca_firm_clients
  FOR EACH ROW EXECUTE FUNCTION ca_firm_clients_revoke_guard();
