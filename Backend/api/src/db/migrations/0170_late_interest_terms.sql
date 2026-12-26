-- T-6703: the yearly rate and free days a company charges on bills paid late: one row for everyone on a side (party_id empty)
-- and one per party with its own. The interest itself is worked out when asked for, never stored.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE late_interest_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  side text NOT NULL CHECK (side IN ('receivable', 'payable')),
  party_id uuid REFERENCES parties(id) ON DELETE RESTRICT,
  annual_rate numeric(7,4) NOT NULL CHECK (annual_rate >= 0 AND annual_rate <= 100),
  free_days integer NOT NULL DEFAULT 0 CHECK (free_days BETWEEN 0 AND 365),
  removed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX late_interest_terms_one_uq ON late_interest_terms (company_id, side, COALESCE(party_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE removed_at IS NULL;
--> statement-breakpoint
ALTER TABLE late_interest_terms ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE late_interest_terms FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY late_interest_terms_tenant ON late_interest_terms USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON late_interest_terms TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON late_interest_terms FROM books_app;
