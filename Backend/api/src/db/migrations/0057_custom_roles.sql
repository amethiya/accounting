-- 0057_custom_roles (M48): companies and CA firms make their own roles, and a partner chooses which built-in roles its
-- clients may hand out.
--
--   * roles.owner_company_id / owner_ca_firm_id: who made the role. A role belongs to one company or one firm and can only
--     be given to people there; a trigger refuses anything else, on top of the service check.
--   * partner_blocked_roles: built-in roles a partner does not offer. No row = offered, so nothing changes for anyone today.
--
-- Neither table has row-level security, like the rest of rbac (0001): permissions are worked out before a tenant is known.
-- Reversible: see 0057_custom_roles.down.sql.

ALTER TABLE roles
  ADD COLUMN owner_company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  ADD COLUMN owner_ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  ADD COLUMN based_on_role_id uuid REFERENCES roles(id) ON DELETE SET NULL,
  ADD COLUMN version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE roles ADD CONSTRAINT roles_owner_chk CHECK (
  num_nonnulls(partner_id, owner_company_id, owner_ca_firm_id) <= 1
  AND (owner_company_id IS NULL OR (scope_type = 'company' AND NOT is_system))
  AND (owner_ca_firm_id IS NULL OR (scope_type = 'ca_firm' AND NOT is_system)));
--> statement-breakpoint
CREATE UNIQUE INDEX roles_company_name_key ON roles (owner_company_id, lower(name)) WHERE owner_company_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX roles_ca_firm_name_key ON roles (owner_ca_firm_id, lower(name)) WHERE owner_ca_firm_id IS NOT NULL;
--> statement-breakpoint

CREATE FUNCTION user_role_assignments_check_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM roles r WHERE r.id = NEW.role_id
              AND COALESCE(r.owner_company_id, r.owner_ca_firm_id) IS NOT NULL
              AND COALESCE(r.owner_company_id, r.owner_ca_firm_id) IS DISTINCT FROM NEW.scope_id) THEN
    RAISE EXCEPTION 'role % belongs to another company or firm', NEW.role_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER user_role_assignments_owner BEFORE INSERT OR UPDATE OF role_id, scope_id ON user_role_assignments
  FOR EACH ROW EXECUTE FUNCTION user_role_assignments_check_owner();
--> statement-breakpoint

CREATE TABLE partner_blocked_roles (
  partner_id uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, role_id)
);
