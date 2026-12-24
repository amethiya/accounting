-- T-0702 — Members and roles: per-scope membership state, firm memberships,
-- and the user's stored language.
--
-- NUMBERING: the ticket calls this 0010_members, but 0010..0012 are taken
-- (engagement partner, accounting, company profile): next free index is 0013.
--
-- 1. `users.locale` is nullable; NULL means "follow the company or brand
--    default". The allowed codes are validated by Zod (localeCode), not here,
--    so adding a language never needs a migration.
-- 2. `company_memberships` gains a status and the role snapshot taken at
--    deactivation (`previous_role_ids`). A membership never grants anything:
--    "is a member" is derived from role assignments (Q-TEN-04 A); the row
--    carries `joined_at` (created_at) and, once deactivated, the snapshot.
-- 3. `ca_firm_memberships` is the same record for firm staff, so a removed
--    staff member leaves a trace. RLS (forced): platform, the firm itself, or
--    the firm's partner may read; only platform or the firm itself may write.

ALTER TABLE users ADD COLUMN locale text;
--> statement-breakpoint
CREATE TYPE member_status AS ENUM ('active', 'deactivated');
--> statement-breakpoint
ALTER TABLE company_memberships
  ADD COLUMN status member_status NOT NULL DEFAULT 'active',
  ADD COLUMN deactivated_at timestamptz,
  ADD COLUMN deactivated_by uuid REFERENCES users(id),
  ADD COLUMN previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT company_memberships_deactivated_chk
    CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL));
--> statement-breakpoint
CREATE TABLE ca_firm_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status member_status NOT NULL DEFAULT 'active',
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES users(id),
  previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ca_firm_memberships_deactivated_chk CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX ca_firm_memberships_firm_user_key ON ca_firm_memberships (ca_firm_id, user_id);
--> statement-breakpoint
CREATE INDEX ca_firm_memberships_user_idx ON ca_firm_memberships (user_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ca_firm_memberships TO books_app;
--> statement-breakpoint
ALTER TABLE ca_firm_memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ca_firm_memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ca_firm_memberships_tenant_isolation ON ca_firm_memberships
  USING (
    app_is_platform_scope()
    OR ca_firm_id = app_current_ca_firm()
    OR (
      app_is_partner_scope()
      AND EXISTS (SELECT 1 FROM ca_firms f WHERE f.id = ca_firm_id AND f.partner_id = app_current_partner())
    )
  )
  WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm());
