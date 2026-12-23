-- 0102_refer_and_earn (M26): a customer of the platform recommends the product and gets money off its own bills.
--
--   * referral_settings: one row, the platform's rules. Off until staff turn it on
--   * referral_codes: one code per customer (a company or a partner), made the first time it opens the page
--   * referrals: who brought whom. The amounts are copied, so changing the rules never changes a promise already made
--   * referral_credits: money off, as a list of plus and minus lines. The balance is their sum. Lines are never changed or deleted
--   * billing_invoices.credit_applied: how much of a bill the credit pays. `total` stays the full price with its tax
--   * website_leads.referral_code: the code a visitor arrived with, for staff to use when they give the plan
--   * RLS (forced): platform only. A customer's own page is answered by the service, which works out who is asking first
--
-- Reversible: see 0102_refer_and_earn.down.sql.

CREATE TABLE referral_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  referrer_reward numeric(18,2) NOT NULL DEFAULT 500 CHECK (referrer_reward BETWEEN 0 AND 100000),
  friend_reward numeric(18,2) NOT NULL DEFAULT 500 CHECK (friend_reward BETWEEN 0 AND 100000),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_settings_reward_chk CHECK (NOT enabled OR referrer_reward > 0)
);
--> statement-breakpoint
INSERT INTO referral_settings DEFAULT VALUES;
--> statement-breakpoint

CREATE TABLE referral_codes (
  code text PRIMARY KEY CHECK (code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  partner_id uuid UNIQUE REFERENCES partners(id),
  company_id uuid UNIQUE REFERENCES companies(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_codes_owner_chk CHECK (num_nonnulls(partner_id, company_id) = 1)
);
--> statement-breakpoint

CREATE TABLE referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL REFERENCES referral_codes(code),
  friend_partner_id uuid REFERENCES partners(id),
  friend_company_id uuid REFERENCES companies(id),
  -- joined: waiting for the friend's first payment. earned: the referrer got its money off. declined: staff refused it.
  status text NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'earned', 'declined')),
  referrer_reward numeric(18,2) NOT NULL CHECK (referrer_reward >= 0),
  friend_reward numeric(18,2) NOT NULL CHECK (friend_reward >= 0),
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  earned_at timestamptz,
  earned_bill_id uuid REFERENCES billing_invoices(id),
  decline_reason text CHECK (char_length(decline_reason) <= 500),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referrals_friend_chk CHECK (num_nonnulls(friend_partner_id, friend_company_id) = 1),
  CONSTRAINT referrals_earned_chk CHECK ((status = 'earned') = (earned_at IS NOT NULL AND earned_bill_id IS NOT NULL)),
  CONSTRAINT referrals_declined_chk CHECK ((status = 'declined') = (decline_reason IS NOT NULL))
);
--> statement-breakpoint
-- A customer can be brought in once.
CREATE UNIQUE INDEX referrals_friend_key ON referrals (COALESCE(friend_partner_id, friend_company_id));
--> statement-breakpoint
CREATE INDEX referrals_code_idx ON referrals (code);
--> statement-breakpoint
CREATE INDEX referrals_joined_idx ON referrals (joined_at DESC);
--> statement-breakpoint

CREATE TABLE referral_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid REFERENCES partners(id),
  company_id uuid REFERENCES companies(id),
  kind text NOT NULL CHECK (kind IN ('referrer_reward', 'friend_reward', 'used_on_bill', 'bill_cancelled')),
  amount numeric(18,2) NOT NULL,
  referral_id uuid REFERENCES referrals(id),
  billing_invoice_id uuid REFERENCES billing_invoices(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_credits_owner_chk CHECK (num_nonnulls(partner_id, company_id) = 1),
  CONSTRAINT referral_credits_sign_chk CHECK (CASE WHEN kind = 'used_on_bill' THEN amount < 0 ELSE amount > 0 END),
  CONSTRAINT referral_credits_source_chk CHECK (CASE WHEN kind IN ('referrer_reward', 'friend_reward') THEN referral_id IS NOT NULL ELSE billing_invoice_id IS NOT NULL END)
);
--> statement-breakpoint
CREATE INDEX referral_credits_owner_idx ON referral_credits (COALESCE(partner_id, company_id));
--> statement-breakpoint
-- A reward is given once, and a bill takes or returns credit once, whatever runs twice.
CREATE UNIQUE INDEX referral_credits_reward_key ON referral_credits (referral_id, kind) WHERE referral_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX referral_credits_bill_key ON referral_credits (billing_invoice_id, kind) WHERE billing_invoice_id IS NOT NULL;
--> statement-breakpoint

ALTER TABLE billing_invoices ADD COLUMN credit_applied numeric(18,2) NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_credit_chk CHECK (credit_applied BETWEEN 0 AND total);
--> statement-breakpoint
ALTER TABLE billing_invoices DROP CONSTRAINT billing_invoices_paid_via_check;
--> statement-breakpoint
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_paid_via_check CHECK (paid_via IN ('gateway', 'manual', 'credit'));
--> statement-breakpoint
ALTER TABLE website_leads ADD COLUMN referral_code text CHECK (referral_code ~ '^[A-HJKMNP-Z2-9]{8}$');
--> statement-breakpoint

GRANT SELECT, UPDATE ON referral_settings TO books_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON referral_codes, referral_credits TO books_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON referrals TO books_app;
--> statement-breakpoint
-- 0001's default privileges grant everything on new tables: take back what must never happen.
REVOKE INSERT, DELETE ON referral_settings FROM books_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON referral_codes, referral_credits FROM books_app;
--> statement-breakpoint
REVOKE DELETE ON referrals FROM books_app;
--> statement-breakpoint

ALTER TABLE referral_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referral_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referral_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referral_codes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referrals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referral_credits ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE referral_credits FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY referral_settings_platform ON referral_settings USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY referral_codes_platform ON referral_codes USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY referrals_platform ON referrals USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
--> statement-breakpoint
CREATE POLICY referral_credits_platform ON referral_credits USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
