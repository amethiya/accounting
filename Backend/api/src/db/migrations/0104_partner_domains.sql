-- 0104_partner_domains (T-5601, white labelling): a partner's own web address, such as books.sharma.in.
--
--   * one address per partner; it is "connected" once both DNS records were found (connected_at)
--   * a connected address belongs to one partner only; an unproven one blocks nobody
--   * readable by all, like `brands`: the public brand lookup runs before anyone signs in, and DNS records are public
--   * written by platform staff and by the partner itself; the daily re-check runs in the platform scope
--
-- Reversible: see 0104_partner_domains.down.sql.

CREATE TABLE partner_domains (
  partner_id uuid PRIMARY KEY REFERENCES partners(id) ON DELETE CASCADE,
  hostname text NOT NULL CHECK (hostname = lower(hostname) AND char_length(hostname) BETWEEN 4 AND 253),
  token text NOT NULL CHECK (char_length(token) BETWEEN 20 AND 100),
  owner_found boolean NOT NULL DEFAULT false,
  route_found boolean NOT NULL DEFAULT false,
  connected_at timestamptz,
  last_checked_at timestamptz,
  -- Daily checks in a row that did not find both records.
  failed_checks integer NOT NULL DEFAULT 0 CHECK (failed_checks >= 0),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX partner_domains_connected_hostname_key ON partner_domains (hostname) WHERE connected_at IS NOT NULL;
--> statement-breakpoint
ALTER TABLE partner_domains ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE partner_domains FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY partner_domains_read ON partner_domains FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY partner_domains_insert ON partner_domains FOR INSERT
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()));
--> statement-breakpoint
CREATE POLICY partner_domains_update ON partner_domains FOR UPDATE
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()));
--> statement-breakpoint
CREATE POLICY partner_domains_delete ON partner_domains FOR DELETE
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND partner_id = app_current_partner()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON partner_domains TO books_app;
