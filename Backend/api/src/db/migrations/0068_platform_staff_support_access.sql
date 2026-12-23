-- 0068_platform_staff_support_access (M45/M46): the platform's own people, and support access that the customer approves.
--
--   * platform_memberships: the record the other three scopes already keep, for platform staff. There is one platform, so the
--     scope column is a constant and one row per person exists
--   * user_invitations: a fourth scope, `platform`, which names no tenant at all
--   * support_accesses (Q-ROLE-11 A): one staff member asks to look at one company; the company approves for a fixed window,
--     and can end it early. `approved` past expires_at reads as expired; nothing has to run for the window to close
--   * RLS (forced): platform_memberships is platform only. support_accesses is visible to the platform and to the company
--     itself. Rows are a trail: books_app cannot delete them
--
-- Reversible: see 0068_platform_staff_support_access.down.sql.

CREATE TABLE platform_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type scope_type NOT NULL DEFAULT 'platform',
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status member_status NOT NULL DEFAULT 'active',
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES users(id),
  previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_memberships_scope_chk CHECK (scope_type = 'platform'),
  CONSTRAINT platform_memberships_deactivated_chk CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX platform_memberships_scope_user_key ON platform_memberships (scope_type, user_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON platform_memberships TO books_app;
--> statement-breakpoint
REVOKE DELETE ON platform_memberships FROM books_app;
--> statement-breakpoint
ALTER TABLE platform_memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE platform_memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY platform_memberships_platform_only ON platform_memberships
  USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint

ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_type_check;
--> statement-breakpoint
ALTER TABLE user_invitations DROP CONSTRAINT user_invitations_scope_chk;
--> statement-breakpoint
ALTER TABLE user_invitations ADD CONSTRAINT user_invitations_scope_chk CHECK (
  (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL AND partner_id IS NULL) OR
  (scope_type = 'partner' AND partner_id IS NOT NULL AND company_id IS NULL AND ca_firm_id IS NULL) OR
  (scope_type = 'platform' AND partner_id IS NULL AND company_id IS NULL AND ca_firm_id IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX user_invitations_pending_platform_email_key
  ON user_invitations (lower(email)) WHERE status = 'pending' AND scope_type = 'platform';
--> statement-breakpoint

CREATE TYPE support_access_status AS ENUM ('requested', 'approved', 'declined', 'withdrawn', 'ended');
--> statement-breakpoint
CREATE TABLE support_accesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL,
  status support_access_status NOT NULL DEFAULT 'requested',
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  expires_at timestamptz,
  ended_by uuid REFERENCES users(id),
  ended_at timestamptz,
  CONSTRAINT support_accesses_reason_chk CHECK (length(reason) BETWEEN 1 AND 500),
  CONSTRAINT support_accesses_decided_chk CHECK ((status IN ('requested', 'withdrawn')) = (decided_at IS NULL) AND (decided_at IS NULL) = (decided_by IS NULL)),
  -- The window is at most 24 hours, whatever code writes the row.
  CONSTRAINT support_accesses_window_chk CHECK ((status IN ('approved', 'ended')) = (expires_at IS NOT NULL) AND (expires_at IS NULL OR expires_at <= decided_at + interval '24 hours')),
  CONSTRAINT support_accesses_ended_chk CHECK ((status IN ('withdrawn', 'ended')) = (ended_at IS NOT NULL) AND (ended_at IS NULL) = (ended_by IS NULL)),
  -- Nobody approves their own request.
  CONSTRAINT support_accesses_not_self_chk CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX support_accesses_one_request_key ON support_accesses (company_id, requested_by) WHERE status = 'requested';
--> statement-breakpoint
CREATE INDEX support_accesses_company_idx ON support_accesses (company_id, requested_at DESC);
--> statement-breakpoint
CREATE INDEX support_accesses_live_idx ON support_accesses (requested_by, company_id, expires_at) WHERE status = 'approved';
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON support_accesses TO books_app;
--> statement-breakpoint
REVOKE DELETE ON support_accesses FROM books_app;
--> statement-breakpoint
ALTER TABLE support_accesses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE support_accesses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY support_accesses_tenant_isolation ON support_accesses
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
