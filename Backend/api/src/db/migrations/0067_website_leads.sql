-- 0067_website_leads (T-5002, M50): demo requests from the public website (Q-WEB-03 A).
--
--   * platform data: no company_id, forced RLS
--   * anyone may INSERT a fresh request (the public form has no session); only platform scope may read, update or delete
--   * DELETE is allowed on purpose: these are a visitor's personal details, not books. They go after 12 months, or sooner
--     when the visitor asks.
--
-- Reversible: see 0067_website_leads.down.sql.

CREATE TABLE website_leads (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  phone text CHECK (char_length(phone) <= 20),
  organisation text CHECK (char_length(organisation) <= 160),
  audience text NOT NULL CHECK (audience IN ('business', 'accountant', 'partner')),
  message text CHECK (char_length(message) <= 2000),
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'hi')),
  consent_version text NOT NULL CHECK (char_length(consent_version) BETWEEN 1 AND 20),
  consent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
--> statement-breakpoint

CREATE INDEX website_leads_status_created_idx ON website_leads (status, created_at DESC);
--> statement-breakpoint
CREATE INDEX website_leads_created_idx ON website_leads (created_at DESC);
--> statement-breakpoint

ALTER TABLE website_leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE website_leads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY website_leads_public_insert ON website_leads FOR INSERT
  WITH CHECK (status = 'new' AND updated_by IS NULL);
--> statement-breakpoint
CREATE POLICY website_leads_platform_select ON website_leads FOR SELECT
  USING (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY website_leads_platform_update ON website_leads FOR UPDATE
  USING (app_is_platform_scope())
  WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY website_leads_platform_delete ON website_leads FOR DELETE
  USING (app_is_platform_scope());
