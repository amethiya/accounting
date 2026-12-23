-- Down for 0057_custom_roles. Stops, changing nothing, while a custom role exists: dropping the owner columns would
-- turn one company's role into everyone's. Move people to built-in roles and delete the custom ones first.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM roles WHERE COALESCE(owner_company_id, owner_ca_firm_id) IS NOT NULL) THEN
    RAISE EXCEPTION 'custom roles still exist; delete them before going back';
  END IF;
END $$;
DROP TABLE IF EXISTS partner_blocked_roles;
DROP TRIGGER IF EXISTS user_role_assignments_owner ON user_role_assignments;
DROP FUNCTION IF EXISTS user_role_assignments_check_owner();
DROP INDEX IF EXISTS roles_company_name_key;
DROP INDEX IF EXISTS roles_ca_firm_name_key;
ALTER TABLE roles
  DROP CONSTRAINT IF EXISTS roles_owner_chk,
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS based_on_role_id,
  DROP COLUMN IF EXISTS owner_ca_firm_id,
  DROP COLUMN IF EXISTS owner_company_id;
