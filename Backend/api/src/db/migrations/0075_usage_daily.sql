-- 0075_usage_daily (M46): which parts of the app people use, so the platform can see what to improve.
--
--   * usage_daily: one row per person, workplace, part of the app and day. Counters only: no names of records, no amounts,
--     nothing from the books. The admin portal shows it added up per part and per firm, never per person
--   * RLS (forced): platform only, for reading and for writing. The API writes it from its own short transaction
--
-- Reversible: see 0075_usage_daily.down.sql.

CREATE TABLE usage_daily (
  day date NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  audience text NOT NULL,
  ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES partners(id) ON DELETE CASCADE,
  area text NOT NULL,
  opens integer NOT NULL DEFAULT 0,
  changes integer NOT NULL DEFAULT 0,
  corrections integer NOT NULL DEFAULT 0,
  plan_blocks integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  slow integer NOT NULL DEFAULT 0,
  CONSTRAINT usage_daily_audience_chk CHECK (audience IN ('accountant', 'business')),
  CONSTRAINT usage_daily_firm_chk CHECK (audience = 'accountant' OR ca_firm_id IS NULL),
  CONSTRAINT usage_daily_counts_chk CHECK (opens >= 0 AND changes >= 0 AND corrections >= 0 AND plan_blocks >= 0 AND failures >= 0 AND slow >= 0),
  CONSTRAINT usage_daily_key UNIQUE NULLS NOT DISTINCT (day, user_id, audience, ca_firm_id, partner_id, area)
);
--> statement-breakpoint
CREATE INDEX usage_daily_firm_idx ON usage_daily (ca_firm_id, day) WHERE ca_firm_id IS NOT NULL;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON usage_daily TO books_app;
--> statement-breakpoint
ALTER TABLE usage_daily ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE usage_daily FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY usage_daily_platform_only ON usage_daily
  USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
