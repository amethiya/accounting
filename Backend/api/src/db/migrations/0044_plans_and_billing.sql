-- T-2201 (M26): plans, subscriptions, bills, payments and usage (docs/product-plan.md 5.2).
--
-- NUMBERING: 0042 and 0043 are reserved for features built in parallel; 0044 is this one.
--
-- Owner / issuer = who sells: the platform, or a partner reselling to its own clients (M43).
-- Subject = who buys: a partner or a company. A subject has at most one live subscription.
-- What a subscription allows on a given day is worked out from dates by the API, never stored, so it cannot go stale.
-- Commercial records only: nothing here is a voucher in anybody's books.

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type text NOT NULL CHECK (owner_type IN ('platform', 'partner')),
  owner_id uuid REFERENCES partners(id),
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  description text CHECK (char_length(description) <= 500),
  audience text NOT NULL CHECK (audience IN ('partner', 'company')),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('month', 'year')),
  base_price numeric(18,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0),
  price_per_client numeric(18,2) NOT NULL DEFAULT 0 CHECK (price_per_client >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  trial_days integer NOT NULL DEFAULT 14 CHECK (trial_days BETWEEN 0 AND 90),
  is_public boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plans_owner_chk CHECK ((owner_type = 'partner') = (owner_id IS NOT NULL)),
  -- A partner sells to companies only; a price per client only makes sense for a partner's plan.
  CONSTRAINT plans_audience_chk CHECK ((owner_type = 'platform' OR audience = 'company') AND (audience = 'partner' OR price_per_client = 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX plans_owner_code_key ON plans (owner_type, COALESCE(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), code);
--> statement-breakpoint
CREATE INDEX plans_owner_idx ON plans (owner_id);
--> statement-breakpoint

-- A feature is included when it has an enabled row. A limit is unlimited when it has no row.
CREATE TABLE plan_entitlements (
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('feature', 'limit')),
  enabled boolean NOT NULL DEFAULT true,
  limit_value numeric(18,0) CHECK (limit_value >= 0),
  PRIMARY KEY (plan_id, key),
  CONSTRAINT plan_entitlements_limit_chk CHECK ((kind = 'limit') = (limit_value IS NOT NULL))
);
--> statement-breakpoint

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_type text NOT NULL CHECK (issuer_type IN ('platform', 'partner')),
  issuer_id uuid REFERENCES partners(id),
  subject_type text NOT NULL CHECK (subject_type IN ('partner', 'company')),
  partner_id uuid REFERENCES partners(id),
  company_id uuid REFERENCES companies(id),
  plan_id uuid NOT NULL REFERENCES plans(id),
  -- Takes over at the next renewal.
  next_plan_id uuid REFERENCES plans(id),
  status text NOT NULL CHECK (status IN ('trialing', 'active', 'cancelled')),
  trial_ends_at timestamptz,
  -- Period n runs from anchor + n cycles, so a subscription started on the 31st does not drift.
  anchor_date date,
  period_index integer NOT NULL DEFAULT 0,
  current_period_start date,
  current_period_end date,
  cancelled_at timestamptz,
  -- Set when the plan is taken away again; the row stays as history.
  ended_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_issuer_chk CHECK ((issuer_type = 'partner') = (issuer_id IS NOT NULL)),
  CONSTRAINT subscriptions_subject_chk CHECK (
    (subject_type = 'partner' AND partner_id IS NOT NULL AND company_id IS NULL AND issuer_type = 'platform') OR
    (subject_type = 'company' AND company_id IS NOT NULL AND partner_id IS NULL)),
  CONSTRAINT subscriptions_dates_chk CHECK (
    (status <> 'trialing' OR trial_ends_at IS NOT NULL) AND
    (status <> 'active' OR (anchor_date IS NOT NULL AND current_period_start IS NOT NULL AND current_period_end >= current_period_start)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX subscriptions_live_partner_key ON subscriptions (partner_id) WHERE ended_at IS NULL AND partner_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX subscriptions_live_company_key ON subscriptions (company_id) WHERE ended_at IS NULL AND company_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX subscriptions_plan_idx ON subscriptions (plan_id) WHERE ended_at IS NULL;
--> statement-breakpoint
CREATE INDEX subscriptions_renewal_idx ON subscriptions (current_period_end) WHERE ended_at IS NULL AND status = 'active';
--> statement-breakpoint

-- One row per seller. The tax rate is entered by finance staff: no rate is assumed (HANDOFF 9.5, 9.9).
CREATE TABLE billing_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_type text NOT NULL CHECK (issuer_type IN ('platform', 'partner')),
  issuer_id uuid REFERENCES partners(id),
  number_prefix text NOT NULL DEFAULT 'BILL-',
  next_number bigint NOT NULL DEFAULT 1,
  payment_terms_days integer NOT NULL DEFAULT 7 CHECK (payment_terms_days BETWEEN 0 AND 90),
  grace_days integer NOT NULL DEFAULT 30 CHECK (grace_days BETWEEN 0 AND 180),
  seller_name text,
  seller_address text,
  seller_tax_id text,
  tax_label text,
  tax_rate numeric(5,2) CHECK (tax_rate >= 0),
  payment_instructions text,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_settings_issuer_chk CHECK ((issuer_type = 'partner') = (issuer_id IS NOT NULL)),
  CONSTRAINT billing_settings_tax_chk CHECK ((tax_label IS NULL) = (tax_rate IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX billing_settings_issuer_key ON billing_settings (issuer_type, COALESCE(issuer_id, '00000000-0000-0000-0000-000000000000'::uuid));
--> statement-breakpoint
INSERT INTO billing_settings (issuer_type) VALUES ('platform');
--> statement-breakpoint

CREATE TABLE billing_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_type text NOT NULL CHECK (issuer_type IN ('platform', 'partner')),
  issuer_id uuid REFERENCES partners(id),
  number text NOT NULL,
  subscription_id uuid NOT NULL REFERENCES subscriptions(id),
  plan_id uuid NOT NULL REFERENCES plans(id),
  -- Copied, so a later change to the plan, customer or seller never rewrites an old bill.
  plan_name text NOT NULL,
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('month', 'year')),
  subject_name text NOT NULL,
  seller_name text,
  seller_address text,
  seller_tax_id text,
  kind text NOT NULL CHECK (kind IN ('activation', 'period')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'void')),
  issued_on date NOT NULL,
  due_on date NOT NULL,
  period_start date,
  period_end date,
  base_price numeric(18,2) NOT NULL,
  price_per_client numeric(18,2) NOT NULL,
  client_count integer NOT NULL DEFAULT 0,
  subtotal numeric(18,2) NOT NULL,
  tax_label text,
  tax_rate numeric(5,2),
  tax_amount numeric(18,2) NOT NULL,
  total numeric(18,2) NOT NULL CHECK (total > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  paid_on date,
  paid_via text CHECK (paid_via IN ('gateway', 'manual')),
  payment_reference text,
  void_reason text,
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_invoices_sum_chk CHECK (subtotal + tax_amount = total),
  CONSTRAINT billing_invoices_paid_chk CHECK ((status = 'paid') = (paid_on IS NOT NULL AND paid_via IS NOT NULL)),
  CONSTRAINT billing_invoices_period_chk CHECK (kind = 'activation' OR period_start IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX billing_invoices_number_key ON billing_invoices (issuer_type, COALESCE(issuer_id, '00000000-0000-0000-0000-000000000000'::uuid), number);
--> statement-breakpoint
-- The renewal job can run twice without billing the same period twice.
CREATE UNIQUE INDEX billing_invoices_period_key ON billing_invoices (subscription_id, period_start) WHERE status <> 'void' AND period_start IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX billing_invoices_open_activation_key ON billing_invoices (subscription_id) WHERE status = 'open' AND kind = 'activation';
--> statement-breakpoint
CREATE INDEX billing_invoices_open_idx ON billing_invoices (subscription_id, due_on) WHERE status = 'open';
--> statement-breakpoint

CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_invoice_id uuid NOT NULL REFERENCES billing_invoices(id),
  gateway text NOT NULL,
  gateway_ref text NOT NULL,
  -- `unapplied`: money arrived for a bill that was already paid or void. Finance has to look at it.
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'unapplied')),
  amount numeric(18,2) NOT NULL,
  payload jsonb,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX payment_attempts_ref_key ON payment_attempts (gateway, gateway_ref);
--> statement-breakpoint
CREATE INDEX payment_attempts_invoice_idx ON payment_attempts (billing_invoice_id);
--> statement-breakpoint

-- Monthly usage, counted in the same transaction as the action. Only kept for a subject that has a subscription.
CREATE TABLE usage_counters (
  subject_type text NOT NULL CHECK (subject_type IN ('partner', 'company')),
  subject_id uuid NOT NULL,
  key text NOT NULL,
  period_start date NOT NULL,
  used numeric(18,0) NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_type, subject_id, key, period_start)
);
--> statement-breakpoint

-- Financial history is never deleted (HANDOFF 9.10). 0001's default privileges grant DELETE on new tables: take it back.
REVOKE DELETE ON plans, subscriptions, billing_settings, billing_invoices, payment_attempts, usage_counters FROM books_app;
--> statement-breakpoint

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE plans FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE plan_entitlements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE plan_entitlements FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_invoices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payment_attempts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payment_attempts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE usage_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- A partner reads and writes only what it owns or sells. Its own purchase from the platform is written by the platform
-- side of the service, never by the partner's session, so a partner cannot extend its own trial or mark its own bill paid.
CREATE POLICY plans_owner ON plans
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND owner_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND owner_type = 'partner' AND owner_id = app_current_partner()));
--> statement-breakpoint
CREATE POLICY plan_entitlements_owner ON plan_entitlements
  USING (app_is_platform_scope() OR EXISTS (SELECT 1 FROM plans p WHERE p.id = plan_id))
  WITH CHECK (app_is_platform_scope() OR EXISTS (SELECT 1 FROM plans p WHERE p.id = plan_id));
--> statement-breakpoint
CREATE POLICY subscriptions_issuer ON subscriptions
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND issuer_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (
    app_is_partner_scope() AND issuer_type = 'partner' AND issuer_id = app_current_partner()
    AND EXISTS (SELECT 1 FROM companies c WHERE c.id = company_id AND c.partner_id = app_current_partner())));
--> statement-breakpoint
CREATE POLICY subscriptions_subject_read ON subscriptions FOR SELECT
  USING ((app_is_partner_scope() AND partner_id = app_current_partner()) OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY billing_settings_issuer ON billing_settings
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND issuer_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND issuer_type = 'partner' AND issuer_id = app_current_partner()));
--> statement-breakpoint
CREATE POLICY billing_invoices_issuer ON billing_invoices
  USING (app_is_platform_scope() OR (app_is_partner_scope() AND issuer_id = app_current_partner()))
  WITH CHECK (app_is_platform_scope() OR (app_is_partner_scope() AND issuer_type = 'partner' AND issuer_id = app_current_partner()));
--> statement-breakpoint
CREATE POLICY billing_invoices_subject_read ON billing_invoices FOR SELECT
  USING (EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = subscription_id));
--> statement-breakpoint
CREATE POLICY payment_attempts_platform ON payment_attempts
  USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY usage_counters_platform ON usage_counters
  USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint

-- The one place that turns dates into a state. `trial_ended`, `suspended` and `ended` are read-only; data is never deleted
-- (Q-PLAN-04 A). An unpaid bill first shows as `past_due`, and only blocks changes once the grace days are over.
CREATE FUNCTION billing_state(p_status text, p_trial_ends_at timestamptz, p_period_end date, p_oldest_due date, p_grace integer) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_status = 'trialing' THEN CASE WHEN now() < p_trial_ends_at THEN 'trialing' ELSE 'trial_ended' END
    WHEN p_oldest_due IS NOT NULL AND t.today > p_oldest_due + p_grace THEN 'suspended'
    WHEN p_status = 'cancelled' THEN
      CASE WHEN CASE WHEN p_period_end IS NULL THEN now() < p_trial_ends_at ELSE t.today <= p_period_end END THEN 'cancelled' ELSE 'ended' END
    WHEN p_oldest_due IS NOT NULL AND t.today > p_oldest_due THEN 'past_due'
    ELSE 'active'
  END
  FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS today) t;
$$;
--> statement-breakpoint

-- The next three functions run with platform reach for their own body only (`SET` on the function restores the session
-- on return), because a company or firm session cannot see its partner's subscription and must not. They take ids the
-- caller was already admitted to, and return only what the plan check needs.

-- The live subscriptions that decide what a request may do: the company's own, and its partner's.
CREATE FUNCTION billing_cover(p_company uuid, p_ca_firm uuid, p_partner uuid)
RETURNS TABLE (
  subscription_id uuid, subject_type text, subject_id uuid, issuer_type text, issuer_id uuid, plan_id uuid, plan_name text,
  state text, trial_ends_at timestamptz, current_period_end date, oldest_due date, grace_days integer,
  features text[], limits jsonb
)
LANGUAGE sql STABLE SET app.scope_type = 'platform' AS $$
  WITH who AS (
    SELECT COALESCE(
      p_partner,
      (SELECT c.partner_id FROM companies c WHERE c.id = p_company),
      (SELECT f.partner_id FROM ca_firms f WHERE f.id = p_ca_firm)) AS partner_id
  )
  SELECT s.id, s.subject_type, COALESCE(s.partner_id, s.company_id), s.issuer_type, s.issuer_id, s.plan_id, p.name,
         billing_state(s.status, s.trial_ends_at, s.current_period_end, d.oldest_due, g.grace_days),
         s.trial_ends_at, s.current_period_end, d.oldest_due, g.grace_days,
         COALESCE((SELECT array_agg(e.key) FROM plan_entitlements e WHERE e.plan_id = s.plan_id AND e.kind = 'feature' AND e.enabled), '{}'),
         COALESCE((SELECT jsonb_object_agg(e.key, e.limit_value) FROM plan_entitlements e WHERE e.plan_id = s.plan_id AND e.kind = 'limit'), '{}'::jsonb)
    FROM subscriptions s
    JOIN plans p ON p.id = s.plan_id
    CROSS JOIN LATERAL (SELECT min(i.due_on) AS oldest_due FROM billing_invoices i WHERE i.subscription_id = s.id AND i.status = 'open' AND i.kind = 'period') d
    CROSS JOIN LATERAL (SELECT COALESCE((SELECT b.grace_days FROM billing_settings b WHERE b.issuer_type = s.issuer_type AND b.issuer_id IS NOT DISTINCT FROM s.issuer_id), 30) AS grace_days) g
   WHERE s.ended_at IS NULL
     AND (s.company_id = p_company OR s.partner_id = (SELECT partner_id FROM who));
$$;
--> statement-breakpoint

-- How much of a limit is in use now.
CREATE FUNCTION billing_usage(p_subject_type text, p_subject_id uuid, p_key text) RETURNS bigint
LANGUAGE sql STABLE SET app.scope_type = 'platform' AS $$
  SELECT CASE
    WHEN p_key = 'limit.companies' THEN
      (SELECT count(*) FROM companies c WHERE c.partner_id = p_subject_id AND c.status = 'active')
    WHEN p_key = 'limit.practice_seats' THEN
      (SELECT count(DISTINCT a.user_id) FROM user_role_assignments a JOIN ca_firms f ON f.id = a.scope_id WHERE a.scope_type = 'ca_firm' AND f.partner_id = p_subject_id)
      + (SELECT count(*) FROM user_invitations v JOIN ca_firms f ON f.id = v.ca_firm_id WHERE f.partner_id = p_subject_id AND v.status = 'pending' AND v.expires_at > now())
    WHEN p_key = 'limit.users' AND p_subject_type = 'company' THEN
      (SELECT count(DISTINCT a.user_id) FROM user_role_assignments a WHERE a.scope_type = 'company' AND a.scope_id = p_subject_id)
      + (SELECT count(*) FROM user_invitations v WHERE v.company_id = p_subject_id AND v.status = 'pending' AND v.expires_at > now())
    ELSE
      COALESCE((SELECT u.used FROM usage_counters u
                 WHERE u.subject_type = p_subject_type AND u.subject_id = p_subject_id AND u.key = p_key
                   AND u.period_start = date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date), 0)::bigint
  END;
$$;
--> statement-breakpoint

-- Adds to this month's counter and returns the new total. The row lock makes two simultaneous requests take turns.
CREATE FUNCTION billing_consume(p_subject_type text, p_subject_id uuid, p_key text, p_quantity integer) RETURNS bigint
LANGUAGE sql VOLATILE SET app.scope_type = 'platform' AS $$
  INSERT INTO usage_counters AS u (subject_type, subject_id, key, period_start, used)
  VALUES (p_subject_type, p_subject_id, p_key, date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date, p_quantity)
  ON CONFLICT (subject_type, subject_id, key, period_start) DO UPDATE SET used = u.used + EXCLUDED.used, updated_at = now()
  RETURNING u.used::bigint;
$$;
--> statement-breakpoint

-- Example plans for accounting firms (Q-PLAN-01 A) as drafts with no price: finance sets the price and publishes. A draft cannot be given to anyone.
INSERT INTO plans (owner_type, code, name, description, audience, billing_cycle, trial_days, is_public, sort_order) VALUES
  ('platform', 'ca-free', 'CA Free', 'For an accounting firm starting out. Prepare work for any number of clients; posting needs a paid plan.', 'partner', 'month', 0, true, 10),
  ('platform', 'practice-100', 'Practice 100', 'An accounting firm with up to 100 client companies.', 'partner', 'year', 14, true, 20),
  ('platform', 'practice-500', 'Practice 500', 'An accounting firm with up to 500 client companies, under its own brand.', 'partner', 'year', 14, true, 30),
  ('platform', 'practice-1000', 'Practice 1000', 'An accounting firm with up to 1,000 client companies, under its own brand.', 'partner', 'year', 14, true, 40),
  ('platform', 'statement-converter', 'Statement Converter', 'Turn bank statements into clean entries and export them.', 'partner', 'year', 14, true, 50);
--> statement-breakpoint

-- The two plans for a business. Names, prices, contents, "per month" and "GST on top" were confirmed by the PO on
-- 2026-12-23, so both are on sale. Nobody is on a plan until it is given to them.
INSERT INTO plans (owner_type, code, name, description, audience, billing_cycle, base_price, trial_days, is_public, sort_order, status) VALUES
  ('platform', 'silver', 'Silver', 'GST billing, accounting, stock and bank statements for one business.', 'company', 'month', 2000, 14, true, 60, 'active'),
  ('platform', 'gold', 'Gold', 'Everything in Silver, plus budgets, approval levels, group reports and the AI helper.', 'company', 'month', 5000, 14, true, 70, 'active');
--> statement-breakpoint
INSERT INTO plan_entitlements (plan_id, key, kind)
SELECT p.id, f.key, 'feature' FROM plans p
  JOIN (VALUES
    ('ca-free', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working']),
    ('practice-100', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working','feature.posting','feature.budgets','feature.approval_levels','feature.group_reports','feature.assistant']),
    ('practice-500', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working','feature.posting','feature.white_label','feature.custom_roles','feature.budgets','feature.approval_levels','feature.group_reports','feature.assistant']),
    ('practice-1000', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working','feature.posting','feature.white_label','feature.custom_roles','feature.budgets','feature.approval_levels','feature.group_reports','feature.assistant']),
    ('statement-converter', ARRAY['feature.statement','feature.banking']),
    ('silver', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working','feature.posting']),
    ('gold', ARRAY['feature.sales','feature.purchase','feature.expenses','feature.banking','feature.statement','feature.inventory','feature.gst_working','feature.posting','feature.budgets','feature.approval_levels','feature.group_reports','feature.assistant','feature.custom_roles'])
  ) AS x(code, keys) ON x.code = p.code
  CROSS JOIN LATERAL unnest(x.keys) AS f(key);
--> statement-breakpoint
INSERT INTO plan_entitlements (plan_id, key, kind, limit_value)
SELECT p.id, 'limit.companies', 'limit', x.n FROM plans p
  JOIN (VALUES ('practice-100', 100), ('practice-500', 500), ('practice-1000', 1000)) AS x(code, n) ON x.code = p.code;
