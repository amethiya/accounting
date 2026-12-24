-- Down migration for 0068_platform_staff_support_access.sql (M45/M46).
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0068_platform_staff_support_access.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = <this entry's `when` in _journal.json>"
-- Platform invitations, platform membership records and the support access history are removed; the role assignments people hold are not.
DROP TABLE support_accesses;
DROP TYPE support_access_status;
DROP INDEX user_invitations_pending_platform_email_key;
DELETE FROM user_invitations WHERE scope_type = 'platform';
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_chk;
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_type_check CHECK (scope_type IN ('company', 'ca_firm', 'partner'));
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_chk CHECK (
  (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'partner' AND partner_id IS NOT NULL AND company_id IS NULL AND ca_firm_id IS NULL));
DROP TABLE platform_memberships;
