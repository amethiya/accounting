-- T-0703 — Invitations: invite by email, accept with a password.
--
-- NUMBERING: the ticket calls this 0011_invitations; 0011..0014 are taken
-- (accounting, company profile, members, statement posting), so the next free
-- index is 0015.
--
-- One invitation = one scope (a company OR a CA firm) + 1..10 roles of that
-- scope. The token itself is never stored: `token_hash` is SHA-256(token) in
-- hex, a resend replaces it (the old link dies), acceptance flips `status`.
-- "Expired" is derived (status = 'pending' AND expires_at < now()), not stored.
--
-- RLS (forced): platform, the company / firm itself, or (firms only) the
-- firm's partner may READ; only platform or the scope itself may WRITE. The
-- two public routes (lookup, accept) run under a temporary platform session
-- (users.invitations.public.ts), exactly like the T-0601 admission reads.

CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'revoked');
--> statement-breakpoint
CREATE TABLE user_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type scope_type NOT NULL CHECK (scope_type IN ('company', 'ca_firm')),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  role_ids uuid[] NOT NULL CHECK (cardinality(role_ids) BETWEEN 1 AND 10),
  locale text,
  token_hash char(64) NOT NULL,
  status invitation_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  send_count integer NOT NULL DEFAULT 1,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  invited_user_id uuid NOT NULL REFERENCES users(id),
  invited_by uuid NOT NULL REFERENCES users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_invitations_scope_chk CHECK (
    (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL) OR
    (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX user_invitations_token_hash_key ON user_invitations (token_hash);
--> statement-breakpoint
CREATE UNIQUE INDEX user_invitations_pending_company_email_key
  ON user_invitations (company_id, lower(email)) WHERE status = 'pending' AND company_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX user_invitations_pending_firm_email_key
  ON user_invitations (ca_firm_id, lower(email)) WHERE status = 'pending' AND ca_firm_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX user_invitations_company_idx ON user_invitations (company_id, status);
--> statement-breakpoint
CREATE INDEX user_invitations_firm_idx ON user_invitations (ca_firm_id, status);
--> statement-breakpoint
-- No DELETE: an invitation is a trail; it is revoked, never removed.
GRANT SELECT, INSERT, UPDATE ON user_invitations TO books_app;
--> statement-breakpoint
-- 0001's default privileges also grant DELETE on every new table: take it back.
REVOKE DELETE ON user_invitations FROM books_app;
--> statement-breakpoint
ALTER TABLE user_invitations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE user_invitations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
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
