-- Down migration for 0048_partner_onboarding.sql (M44).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0048_partner_onboarding.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = <this entry's `when` in _journal.json>"
-- Partner-scope invitations and partner membership records are removed; the role assignments people already hold are not.
DROP POLICY user_invitations_tenant_isolation ON user_invitations;
DELETE FROM user_invitations WHERE scope_type = 'partner';
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_companion_chk;
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_chk;
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_type_check;
ALTER TABLE user_invitations DROP COLUMN companion_role_ids, DROP COLUMN companion_ca_firm_id, DROP COLUMN partner_id;
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_type_check CHECK (scope_type IN ('company', 'ca_firm'));
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_chk CHECK (
  (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL) OR
  (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL));
CREATE POLICY user_invitations_tenant_isolation ON user_invitations
  USING (
    app_is_platform_scope()
    OR company_id = app_current_company()
    OR ca_firm_id = app_current_ca_firm()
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
  );
DROP TABLE partner_memberships;
