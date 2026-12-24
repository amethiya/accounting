-- 0048_partner_onboarding (M44): partner firms join, and manage their own people.
--
--   * partner_memberships: the same record ca_firm_memberships keeps, for the people of a partner
--   * user_invitations: a third scope, `partner`. A partner OWNER's invitation also names the CA firm created with the
--     partner and the firm roles to grant (companion_*), so one e-mail gives the owner both assignments
--     (product-plan 3.1: Partner Admin at the partner, CA Owner at the firm)
--   * RLS (forced): platform, or the partner itself; never another partner, a firm or a company
--
-- Reversible: see 0048_partner_onboarding.down.sql.

CREATE TABLE partner_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status member_status NOT NULL DEFAULT 'active',
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES users(id),
  previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_memberships_deactivated_chk CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX partner_memberships_partner_user_key ON partner_memberships (partner_id, user_id);
--> statement-breakpoint
CREATE INDEX partner_memberships_user_idx ON partner_memberships (user_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON partner_memberships TO books_app;
--> statement-breakpoint
-- 0001's default privileges also grant DELETE on every new table: a membership is a trail, so take it back.
REVOKE DELETE ON partner_memberships FROM books_app;
--> statement-breakpoint
ALTER TABLE partner_memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE partner_memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY partner_memberships_tenant_isolation ON partner_memberships
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()));
--> statement-breakpoint

ALTER TABLE user_invitations
  ADD COLUMN partner_id uuid REFERENCES partners(id) ON DELETE CASCADE,
  ADD COLUMN companion_ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  ADD COLUMN companion_role_ids uuid[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_type_check;
--> statement-breakpoint
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_type_check CHECK (scope_type IN ('company', 'ca_firm', 'partner'));
--> statement-breakpoint
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_chk;
--> statement-breakpoint
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_chk CHECK (
  (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'partner' AND partner_id IS NOT NULL AND company_id IS NULL AND ca_firm_id IS NULL));
--> statement-breakpoint
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_companion_chk CHECK (
  (companion_ca_firm_id IS NULL AND cardinality(companion_role_ids) = 0) OR
  (scope_type = 'partner' AND companion_ca_firm_id IS NOT NULL AND cardinality(companion_role_ids) BETWEEN 1 AND 10));
--> statement-breakpoint
CREATE UNIQUE INDEX user_invitations_pending_partner_email_key
  ON user_invitations (partner_id, lower(email)) WHERE status = 'pending' AND partner_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX user_invitations_partner_idx ON user_invitations (partner_id, status);
--> statement-breakpoint
DROP POLICY user_invitations_tenant_isolation ON user_invitations;
--> statement-breakpoint
CREATE POLICY user_invitations_tenant_isolation ON user_invitations
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
    OR (app_is_partner_scope() AND partner_id = app_current_partner())
    OR (
      ca_firm_id IS NOT NULL
      AND app_is_partner_scope()
      AND EXISTS (SELECT 1 FROM ca_firms f WHERE f.id = ca_firm_id AND f.partner_id = app_current_partner())
    )
  )
  WITH CHECK (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
    OR (app_is_partner_scope() AND partner_id = app_current_partner())
  );
